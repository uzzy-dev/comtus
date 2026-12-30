/**
 * Comtus hosted GPT proxy — single file, no cross-module imports.
 *
 * Same pass tokens and credit counters as api/anthropic.ts. The OpenAI
 * key exists only as OPENAI_HOSTED_KEY on the server.
 *
 * Route:
 *   POST /api/openai?p=v1/chat/completions — hosted GPT 6.3 Astra
 */

export const config = { runtime: "edge" };

const ALLOWED_ORIGINS = new Set([
  "https://comtus-ai.vercel.app",
  "https://www.comtus-ai.xyz",
  "http://tauri.localhost",
  "tauri://localhost",
  "http://localhost:5173",
  "http://localhost:5199",
  "http://127.0.0.1:5199",
  "http://localhost:4173",
]);

const ALLOWED_HEADERS = [
  "authorization",
  "content-type",
  "x-api-key",
  "openai-organization",
  "openai-project",
  "x-stainless-arch",
  "x-stainless-lang",
  "x-stainless-os",
  "x-stainless-package-version",
  "x-stainless-retry-count",
  "x-stainless-runtime",
  "x-stainless-runtime-version",
  "x-stainless-timeout",
  "x-stainless-helper",
  "x-stainless-helper-method",
].join(",");

function corsHeaders(origin?: string | null): HeadersInit {
  return origin && ALLOWED_ORIGINS.has(origin)
    ? {
        "access-control-allow-origin": origin,
        "access-control-allow-headers": ALLOWED_HEADERS,
        "access-control-allow-methods": "POST,OPTIONS",
        "access-control-expose-headers": "retry-after,request-id,x-request-id",
        vary: "origin",
      }
    : {};
}

function json(status: number, body: Record<string, unknown>, origin?: string | null): Response {
  return new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...corsHeaders(origin) },
  });
}

function cleanEnv(value: string | undefined): string {
  return (value ?? "").trim().replace(/^["']|["']$/g, "").trim();
}

function cleanRedisUrl(): string {
  return cleanEnv(process.env.UPSTASH_REDIS_REST_URL).replace(/\/+$/, "");
}

async function hmacHex(input: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(input));
  let hex = "";
  for (const b of new Uint8Array(sig)) hex += b.toString(16).padStart(2, "0");
  return hex.slice(0, 24);
}

const OPENAI_ORIGIN = "https://api.openai.com";
const PASS_PREFIX = "comtus-pass-v1.";
const HOSTED_MODEL = "gpt-6.3-astra";
const MODEL_RATES = {
  "gpt-6.3-astra": { input: 8000, cacheWrite5m: 10000, cacheWrite1h: 20000, cacheRead: 400, output: 40000 },
} as const;
const REQUEST_MAX_TOKENS = 64000;
const CREDIT_MAX_TOKENS = 16000;
const INPUT_TOKEN_CAP = 100_000;
const MAX_BODY_BYTES = 8 * 1024 * 1024;
const IP_REQUESTS_PER_HOUR = 240;
const ALLOWED_BODY_KEYS = new Set([
  "model",
  "messages",
  "stream",
  "stream_options",
  "max_tokens",
  "max_completion_tokens",
  "reasoning_effort",
]);
const ALLOWED_EFFORT = new Set(["low", "medium", "high", "xhigh"]);

interface TokenUsage {
  input_tokens?: number;
  output_tokens?: number;
  cache_creation_input_tokens?: number;
  cache_read_input_tokens?: number;
  cache_creation?: {
    ephemeral_5m_input_tokens?: number;
    ephemeral_1h_input_tokens?: number;
  };
}

interface OpenAIUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
  prompt_tokens_details?: {
    cached_tokens?: number;
    cache_write_tokens?: number;
  };
}

function whole(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

/** List-price cost in nano-USD. Keep the Astra row identical to src/lib/credits.ts. */
export function costNano(usage: TokenUsage, model: string): number {
  const rate = MODEL_RATES[model as keyof typeof MODEL_RATES];
  if (!rate) throw new Error(`No hosted rate for ${model}`);
  const hour = whole(usage.cache_creation?.ephemeral_1h_input_tokens);
  const fiveSplit = whole(usage.cache_creation?.ephemeral_5m_input_tokens);
  const creation = whole(usage.cache_creation_input_tokens);
  const five = fiveSplit > 0 || hour > 0 ? fiveSplit : Math.max(0, creation - hour);
  return (
    whole(usage.input_tokens) * rate.input +
    five * rate.cacheWrite5m +
    hour * rate.cacheWrite1h +
    whole(usage.cache_read_input_tokens) * rate.cacheRead +
    whole(usage.output_tokens) * rate.output
  );
}

function tokenUsageFromOpenAI(usage: OpenAIUsage): TokenUsage {
  const prompt = whole(usage.prompt_tokens);
  const cached = whole(usage.prompt_tokens_details?.cached_tokens);
  const written = whole(usage.prompt_tokens_details?.cache_write_tokens);
  const uncached = Math.max(0, prompt - cached);
  return {
    input_tokens: Math.max(0, uncached - written),
    output_tokens: usage.completion_tokens,
    cache_read_input_tokens: cached,
    cache_creation_input_tokens: written,
  };
}

interface PassPayload {
  j: string;
  e?: number;
  n?: string;
  q?: number;
  v?: number;
  c?: number;
}

function b64urlDecode(s: string): string {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  return atob(b64 + "===".slice((b64.length + 3) % 4));
}

async function hmac(payloadB64: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(cleanEnv(process.env.PASS_SIGNING_SECRET)),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payloadB64));
  let hex = "";
  for (const b of new Uint8Array(sig)) hex += b.toString(16).padStart(2, "0");
  return hex;
}

async function verifyPass(token: string): Promise<PassPayload | null> {
  if (!token.startsWith(PASS_PREFIX)) return null;
  const rest = token.slice(PASS_PREFIX.length);
  const dot = rest.lastIndexOf(".");
  if (dot <= 0) return null;
  const payloadB64 = rest.slice(0, dot);
  const sigHex = rest.slice(dot + 1);
  const expected = await hmac(payloadB64);
  if (sigHex.length !== expected.length) return null;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= sigHex.charCodeAt(i) ^ expected.charCodeAt(i);
  if (diff !== 0) return null;
  try {
    const payload = JSON.parse(b64urlDecode(payloadB64)) as PassPayload;
    if (!payload || typeof payload.j !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(payload.j) ||
        (payload.v === 3 ? payload.e !== undefined : !Number.isSafeInteger(payload.e) || payload.e! * 1000 <= Date.now())) return null;
    if (payload.v === 2 || payload.v === 3) {
      if (!Number.isSafeInteger(payload.c) || payload.c! <= 0) return null;
      return payload;
    }
    if (!Number.isSafeInteger(payload.q) || payload.q! <= 0) return null;
    return payload;
  } catch {
    return null;
  }
}

const COUNTER_GRACE_S = 30 * 86400;

async function withinQuota(pass: PassPayload): Promise<boolean> {
  const url = cleanRedisUrl();
  const token = cleanEnv(process.env.UPSTASH_REDIS_REST_TOKEN);
  if (!url || !token) throw new Error("quota backend not configured");
  const auth = { headers: { Authorization: `Bearer ${token}` } };
  const res = await fetch(`${url}/incr/pass:${pass.j}`, auth);
  const { result } = (await res.json()) as { result?: number };
  if (!res.ok || typeof result !== "number" || !Number.isSafeInteger(result) || result < 1) throw new Error("quota counter unreadable");
  if (result === 1) {
    await fetch(`${url}/expireat/pass:${pass.j}/${pass.e! + COUNTER_GRACE_S}`, auth).catch(() => undefined);
  }
  return result <= (pass.q ?? 0);
}

async function refundQuota(jti: string): Promise<void> {
  const url = cleanRedisUrl();
  const token = cleanEnv(process.env.UPSTASH_REDIS_REST_TOKEN);
  if (!url || !token) return;
  try {
    await fetch(`${url}/decr/pass:${jti}`, { headers: { Authorization: `Bearer ${token}` } });
  } catch {
    /* counted once - acceptable */
  }
}

async function redisResult(path: string): Promise<unknown> {
  const url = cleanRedisUrl();
  const token = cleanEnv(process.env.UPSTASH_REDIS_REST_TOKEN);
  if (!url || !token) throw new Error("quota backend not configured");
  const res = await fetch(`${url}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  const data = (await res.json()) as { result?: unknown; error?: unknown };
  if (!res.ok || data.error || !("result" in data)) throw new Error("quota backend unreadable");
  return data.result;
}

async function isDenied(jti: string): Promise<boolean> {
  const result = await redisResult(`/get/passdeny:${jti}`);
  if (result !== null && result !== "1" && result !== 1) throw new Error("revocation status unreadable");
  return result === "1" || result === 1;
}

async function incrBy(key: string, amount: number, expireAt?: number): Promise<number> {
  const result = await redisResult(`/incrby/${key}/${amount}`);
  if (typeof result !== "number" || !Number.isSafeInteger(result) || result < amount) throw new Error("quota counter unreadable");
  if (result === amount && expireAt) {
    await redisResult(`/expireat/${key}/${expireAt}`).catch(() => undefined);
  }
  return result;
}

async function decrBy(key: string, amount: number): Promise<void> {
  if (amount <= 0) return;
  try {
    await redisResult(`/decrby/${key}/${amount}`);
  } catch {
    /* a lost refund errs toward the buyer */
  }
}

async function withinIpThrottle(req: Request, secret: string, limitPerHour: number): Promise<boolean> {
  const url = cleanRedisUrl();
  const token = cleanEnv(process.env.UPSTASH_REDIS_REST_TOKEN);
  if (!url || !token || !secret) throw new Error("throttle backend not configured");
  const ip =
    req.headers.get("x-real-ip") ||
    (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() ||
    "unknown";
  const bucket = Math.floor(Date.now() / 3600_000);
  const key = `ipthrottle:${await hmacHex(`${ip}:${bucket}`, secret)}`;
  try {
    const res = await fetch(`${url}/incr/${key}`, { headers: { Authorization: `Bearer ${token}` } });
    const { result } = (await res.json()) as { result?: number };
    if (!res.ok || typeof result !== "number" || !Number.isSafeInteger(result) || result < 1) throw new Error("throttle counter unreadable");
    if (result === 1) {
      await fetch(`${url}/expire/${key}/3600`, { headers: { Authorization: `Bearer ${token}` } });
    }
    return result <= limitPerHour;
  } catch {
    throw new Error("throttle backend unavailable");
  }
}

function allowedModel(model: string): boolean {
  if (model !== HOSTED_MODEL || !(model in MODEL_RATES)) return false;
  const env = cleanEnv(process.env.HOSTED_MODELS);
  if (!env) return true;
  const narrowed = new Set(env.split(",").map((item) => item.trim()).filter(Boolean));
  return narrowed.has(model);
}

function pickBody(raw: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of ALLOWED_BODY_KEYS) {
    if (key in raw) out[key] = raw[key];
  }
  return out;
}

function passFromRequest(req: Request): string {
  const header = (req.headers.get("authorization") ?? "").trim();
  if (header.toLowerCase().startsWith("bearer ")) return header.slice(7).trim();
  return (req.headers.get("x-api-key") ?? "").trim();
}

function estimateInputTokens(body: Record<string, unknown>): number {
  return Math.ceil(JSON.stringify(body.messages ?? "").length / 4);
}

function usageKnown(usage: TokenUsage): boolean {
  return [usage.input_tokens, usage.output_tokens].every(
    (value) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0,
  );
}

const FORWARDED_HEADERS = ["retry-after", "x-request-id", "request-id"] as const;

function passthrough(upstream: Response, body: BodyInit | null, origin: string | null): Response {
  const headers: Record<string, string> = {};
  for (const name of FORWARDED_HEADERS) {
    const value = upstream.headers.get(name);
    if (value) headers[name] = value;
  }
  return new Response(body, {
    status: upstream.status,
    headers: {
      "content-type": upstream.headers.get("content-type") ?? "application/json",
      "cache-control": "no-store",
      ...headers,
      ...corsHeaders(origin),
    },
  });
}

function usageFromSse(text: string): TokenUsage {
  let usage: TokenUsage = {};
  for (const part of text.split("\n\n")) {
    const data = part
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .join("");
    if (!data || data === "[DONE]") continue;
    try {
      const parsed = JSON.parse(data) as { usage?: OpenAIUsage };
      if (parsed.usage) usage = { ...usage, ...tokenUsageFromOpenAI(parsed.usage) };
    } catch {
      /* a non-JSON keepalive is not usage */
    }
  }
  return usage;
}

function meterStream(
  source: ReadableStream<Uint8Array>,
  onDone: (usage: TokenUsage) => Promise<void>,
): ReadableStream<Uint8Array> {
  const reader = source.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let usage: TokenUsage = {};
  let finished = false;
  let complete = false;
  const absorb = (text: string) => {
    usage = { ...usage, ...usageFromSse(text) };
    if (text.split("\n").some((line) => line.startsWith("data:") && line.slice(5).trim() === "[DONE]")) {
      complete = true;
    }
  };
  const finish = async () => {
    if (finished) return;
    finished = true;
    if (buffer) absorb(buffer);
    if (complete) await onDone(usage);
  };
  return new ReadableStream({
    async pull(controller) {
      const { done, value } = await reader.read();
      if (done) {
        buffer += decoder.decode();
        controller.close();
        await finish();
        return;
      }
      controller.enqueue(value);
      buffer += decoder.decode(value, { stream: true });
      const splitAt = buffer.lastIndexOf("\n\n");
      if (splitAt >= 0) {
        absorb(buffer.slice(0, splitAt + 2));
        buffer = buffer.slice(splitAt + 2);
      }
    },
    async cancel() {
      await reader.cancel().catch(() => undefined);
      await finish();
    },
  });
}

async function handleOpenAIProxy(req: Request, origin: string | null): Promise<Response> {
  if (req.method === "OPTIONS") return json(204, {}, origin);
  if (req.method !== "POST") return json(405, { error: "POST only" }, origin);

  if (cleanEnv(process.env.HOSTED_PROXY_OFF) === "1") {
    return json(503, { error: "Hosted models are paused for maintenance." }, origin);
  }

  const secret = cleanEnv(process.env.PASS_SIGNING_SECRET);
  const key = cleanEnv(process.env.OPENAI_HOSTED_KEY);
  if (!secret || !key || !cleanRedisUrl() || !cleanEnv(process.env.UPSTASH_REDIS_REST_TOKEN)) {
    return json(
      503,
      { error: "Hosted models are temporarily unavailable. Please retry shortly or contact support." },
      origin,
    );
  }

  const pass = await verifyPass(passFromRequest(req));
  if (!pass) {
    return json(
      401,
      { error: "Invalid or expired pass. Use the Access Pass issued with your PayPal payment." },
      origin,
    );
  }

  try {
    if (!(await withinIpThrottle(req, secret, IP_REQUESTS_PER_HOUR))) {
      return json(429, { error: "Too many requests from this network. Try again later." }, origin);
    }
  } catch {
    return json(503, { error: "Usage tracking is briefly unavailable - please retry in a moment." }, origin);
  }

  const incoming = new URL(req.url);
  const subPathRaw =
    incoming.searchParams.get("p") ??
    (incoming.pathname.replace(/^\/api\/openai\/?/, "") || "v1/chat/completions");
  if (subPathRaw.replace(/^\/+/, "").replace(/\/+$/, "") !== "v1/chat/completions") {
    return json(404, { error: "Not found." }, origin);
  }

  const bodyText = await req.text();
  if (
    new TextEncoder().encode(bodyText).byteLength > MAX_BODY_BYTES ||
    Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES
  ) {
    return json(413, { error: "Request too large." }, origin);
  }

  let rawBody: Record<string, unknown>;
  try {
    const parsed = JSON.parse(bodyText) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return json(400, { error: "Request body must be a JSON object." }, origin);
    }
    rawBody = parsed as Record<string, unknown>;
  } catch {
    return json(400, { error: "Request body must be JSON." }, origin);
  }

  const body = pickBody(rawBody);
  const credit = pass.v === 2 || pass.v === 3;
  if (typeof body.model !== "string" || !allowedModel(body.model)) {
    return json(403, { error: "Model not included in your pass." }, origin);
  }
  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    return json(400, { error: "Request body must include messages." }, origin);
  }
  if (typeof body.reasoning_effort === "string" && !ALLOWED_EFFORT.has(body.reasoning_effort)) {
    body.reasoning_effort = "high";
  }
  const ceiling = credit ? CREDIT_MAX_TOKENS : REQUEST_MAX_TOKENS;
  const requested =
    typeof body.max_completion_tokens === "number" && Number.isFinite(body.max_completion_tokens)
      ? body.max_completion_tokens
      : typeof body.max_tokens === "number" && Number.isFinite(body.max_tokens)
        ? body.max_tokens
        : ceiling;
  body.max_completion_tokens =
    requested >= 1 ? Math.min(Math.floor(requested), ceiling) : ceiling;
  delete body.max_tokens;
  if (body.stream === true) {
    body.stream_options = { include_usage: true };
  }

  const creditKey = `credit:${pass.j}`;
  try {
    if (await isDenied(pass.j)) {
      return json(401, { error: "This pass has been revoked." }, origin);
    }
  } catch (e) {
    console.error("quota backend error:", e instanceof Error ? e.message : e);
    return json(503, { error: "Usage tracking is briefly unavailable - please retry in a moment." }, origin);
  }

  let inputTokens = 0;
  if (credit) {
    inputTokens = estimateInputTokens(body);
    if (inputTokens > INPUT_TOKEN_CAP) {
      return json(
        413,
        { error: "This notebook is too large for a hosted pass. Use your own key for a larger notebook." },
        origin,
      );
    }
  }

  let reserved = 0;
  try {
    if (credit) {
      const paddedTokens = Math.ceil(inputTokens * 110 / 100) + 1024;
      reserved = costNano(
        { cache_creation: { ephemeral_5m_input_tokens: paddedTokens }, output_tokens: body.max_completion_tokens as number },
        body.model as string,
      );
      const used = await incrBy(creditKey, reserved, pass.e === undefined ? undefined : pass.e + COUNTER_GRACE_S);
      if (used > (pass.c ?? 0)) {
        await decrBy(creditKey, reserved);
        return json(
          402,
          {
            error: "This pass doesn't have enough hosted-model use left for this reply. Try a shorter request, or top up to continue.",
            remaining: Math.max(0, (pass.c ?? 0) - (used - reserved)),
          },
          origin,
        );
      }
    } else if (!(await withinQuota(pass))) {
      return json(402, { error: "This pass has reached its request limit." }, origin);
    }
  } catch (e) {
    console.error("quota backend error:", e instanceof Error ? e.message : e);
    return json(503, { error: "Usage tracking is briefly unavailable - please retry in a moment." }, origin);
  }

  const release = async () => {
    if (credit) await decrBy(creditKey, reserved);
    else await refundQuota(pass.j);
  };

  let upstream: Response;
  try {
    upstream = await fetch(`${OPENAI_ORIGIN}/v1/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${key}`,
      },
      body: JSON.stringify(body),
      redirect: "error",
    });
  } catch (e) {
    console.error("openai upstream unreachable:", e instanceof Error ? e.message : e);
    await release();
    return json(
      502,
      { error: "GPT 6.3 Astra could not be reached. This request was not counted against your pass." },
      origin,
    );
  }

  if (!upstream.ok) {
    await release();
    if (upstream.status === 401 || upstream.status === 403) {
      console.error("openai hosted key rejected:", upstream.status);
      return json(
        503,
        { error: "Hosted models are temporarily unavailable. This request was not counted against your pass." },
        origin,
      );
    }
    return passthrough(upstream, upstream.body, origin);
  }

  if (!credit) return passthrough(upstream, upstream.body, origin);

  const settle = async (usage: TokenUsage) => {
    if (!usageKnown(usage)) {
      console.log(JSON.stringify({ model: body.model, j: pass.j, reserve: reserved, actual: null, status: "kept" }));
      return;
    }
    let actual = reserved;
    try {
      actual = costNano(usage, body.model as string);
    } catch {
      actual = reserved;
    }
    const delta = reserved - actual;
    if (delta > 0) await decrBy(creditKey, delta);
    else if (delta < 0) {
      try {
        await incrBy(creditKey, -delta);
      } catch {
        /* the reply already went out; the overage is logged below */
      }
    }
    console.log(JSON.stringify({ model: body.model, j: pass.j, reserve: reserved, actual, status: "settled" }));
  };

  const contentType = upstream.headers.get("content-type") ?? "";
  if (contentType.includes("text/event-stream") && upstream.body) {
    return passthrough(upstream, meterStream(upstream.body, settle), origin);
  }

  const text = await upstream.text();
  let usage: TokenUsage = {};
  try {
    const parsed = JSON.parse(text) as { usage?: OpenAIUsage };
    if (parsed.usage) usage = tokenUsageFromOpenAI(parsed.usage);
  } catch {
    /* no usage — the reserve stands */
  }
  await settle(usage);
  return passthrough(upstream, text, origin);
}

export default async function handler(req: Request): Promise<Response> {
  const origin = req.headers.get("origin");
  return handleOpenAIProxy(req, origin);
}
