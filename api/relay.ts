/**
 * Device-to-device relay for notebooks — single file, no cross-module
 * imports.
 *
 * The sending device encrypts a notebook before it leaves (AES-GCM, key
 * derived from a code only the two devices see) and uploads the sealed
 * text in parts. This relay stores those parts in Upstash for an hour,
 * hands them to whoever presents the transfer id, and forgets them when
 * the receiver is done. It never sees a key and cannot read what it holds.
 *
 * Routes (all /api/relay):
 *   POST   ?id=&parts=&size=   reserve a transfer
 *   PUT    ?id=&part=          upload one sealed part (text body)
 *   GET    ?id=                transfer status
 *   GET    ?id=&part=          download one part
 *   DELETE ?id=                forget a transfer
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

/** Transfers last an hour: long enough to walk to the other device. */
export const TTL_S = 3600;
/** Base64url characters per part — 512 KB of sealed bytes, under every
 *  request-size limit between here and Upstash. */
export const PART_CHARS = 700_000;
export const MAX_PARTS = 32;
const CREATES_PER_HOUR = 20;
const READS_PER_HOUR = 600;
/** Twenty notebooks, each at the part cap. Uploads were otherwise unlimited. */
const UPLOADS_PER_HOUR = CREATES_PER_HOUR * MAX_PARTS;

/** Crockford base32, the first 8 characters of a transfer code. */
const ID = /^[0-9A-HJKMNP-TV-Z]{8}$/;
const BASE64URL = /^[A-Za-z0-9_-]+$/;

interface Meta {
  parts: number;
  size: number;
}

function corsHeaders(origin: string | null): Record<string, string> {
  return origin && ALLOWED_ORIGINS.has(origin)
    ? {
        "access-control-allow-origin": origin,
        "access-control-allow-headers": "content-type,x-comtus-slot",
        "access-control-allow-methods": "GET,POST,PUT,DELETE,OPTIONS",
        vary: "origin",
      }
    : {};
}

function reply(status: number, body: unknown, origin: string | null, type = "application/json"): Response {
  return new Response(status === 204 ? null : type === "application/json" ? JSON.stringify(body) : String(body), {
    status,
    headers: { "content-type": type, "cache-control": "no-store", ...corsHeaders(origin) },
  });
}

// Preview must never fall back to the shared production store, even with a partial connection.
function relayStore() {
  const preview = process.env.VERCEL_ENV === "preview";
  const url = (preview ? process.env.STUDY_PREVIEW_KV_REST_API_URL : process.env.UPSTASH_REDIS_REST_URL)?.trim();
  const token = (preview ? process.env.STUDY_PREVIEW_KV_REST_API_TOKEN : process.env.UPSTASH_REDIS_REST_TOKEN)?.trim();
  return url && token ? { url, token } : null;
}

async function redis(command: (string | number)[]): Promise<unknown> {
  const store = relayStore();
  if (!store) throw new Error("Missing relay configuration");
  const res = await fetch(store.url, {
    method: "POST",
    headers: {
      authorization: `Bearer ${store.token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(command),
  });
  const body = (await res.json()) as { result?: unknown; error?: string };
  if (!res.ok || body.error) throw new Error(body.error ?? `redis ${res.status}`);
  return body.result;
}

/** Per-IP hourly budget; the IP is hashed before it is used as a key. */
async function withinBudget(req: Request, kind: string, limit: number): Promise<boolean> {
  const ip =
    req.headers.get("x-real-ip") || (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  const bucket = Math.floor(Date.now() / 3_600_000);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`relay:${kind}:${ip}:${bucket}`));
  const key = `relaybudget:${[...new Uint8Array(digest)].slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("")}`;
  const count = Number(await redis(["INCR", key]));
  if (!Number.isSafeInteger(count) || count < 1) throw new Error("relay budget unreadable");
  if (count === 1) await redis(["EXPIRE", key, 3600]);
  return count <= limit;
}

const metaKey = (id: string) => `relay:${id}:meta`;
const partKey = (id: string, part: number) => `relay:${id}:${part}`;
const partKeys = (id: string, parts: number) => Array.from({ length: parts }, (_, i) => partKey(id, i));

async function readMeta(id: string): Promise<Meta | null> {
  const raw = await redis(["GET", metaKey(id)]);
  return typeof raw === "string" ? (JSON.parse(raw) as Meta) : null;
}

/** Readiness is counted from the stored parts themselves. A separate
 *  counter could miss a part whose store succeeded but whose count failed,
 *  and the retry would then be refused, stranding the transfer. */
async function storedParts(id: string, meta: Meta): Promise<number> {
  return Number(await redis(["EXISTS", ...partKeys(id, meta.parts)]));
}

const intParam = (value: string | null) => (value !== null && /^\d{1,9}$/.test(value) ? Number(value) : NaN);

// Cloud slots are separate from one-shot transfers. Only a random capability
// travels in the header. The client keeps an independent encryption secret.
const SYNC_SECONDS = 30 * 86400;
const PRACTICE_SECONDS = 7 * 86400;
const SLOT = /^[0-9A-HJKMNP-TV-Z]{24}$/;
const UPDATE_SLOT = `
  local current = redis.call('GET', KEYS[1])
  if not current or string.sub(current, 1, 36) ~= ARGV[1] then return 0 end
  redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3])
  return 1`;

// Keep only the latest 100 voluntary submissions. A retry of the same
// encrypted submission is idempotent and cannot extend the room's life.
const RECORD_SCORE = `
  local ttl = redis.call('TTL', KEYS[1])
  if ttl < 1 then return 0 end
  local scores = redis.call('GET', KEYS[2]) or ''
  if string.find(scores, ARGV[1], 1, true) then return 1 end
  local next = ARGV[1] .. ',' .. scores
  local pos = 0
  for i = 1,100 do
    pos = string.find(next, ',', pos + 1, true)
    if not pos then break end
  end
  if pos then next = string.sub(next, 1, pos) end
  redis.call('SET', KEYS[2], next, 'EX', ttl)
  return 1`;

async function cloudSlot(req: Request, params: URLSearchParams, origin: string | null) {
  const kind = params.get("slot");
  const token = req.headers.get("x-comtus-slot") ?? "";
  const fail = (status: number, error: string) => reply(status, { error }, origin);
  // Preview deployments can call their own relay without granting CORS to other deployments.
  if (origin && origin !== new URL(req.url).origin && !ALLOWED_ORIGINS.has(origin)) {
    return fail(403, "Origin not permitted.");
  }
  if ((kind !== "practice" && kind !== "sync") || !SLOT.test(token)) return fail(400, "Invalid pairing or study code.");
  const scores = params.has("scores");
  if (scores && kind !== "practice") return fail(400, "Scores require a practice link.");
  const read = req.method === "GET";
  if (!(await withinBudget(req, read ? "slotRead" : scores ? "score" : "slotWrite", read ? 300 : scores ? 120 : 40))) {
    return fail(429, "Too many requests. Try again within the hour.");
  }
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  const key = `relay:${kind}:{${hash}}`;
  const results = key + ":scores";
  const expired = () => fail(404, "The code is incorrect or has expired.");
  if (read) {
    const saved = await redis(["GET", key]);
    if (typeof saved !== "string") return expired();
    if (scores) {
      const list = await redis(["GET", results]);
      return reply(200, typeof list === "string" ? list.split(",").filter(Boolean) : [], origin);
    }
    return reply(200, { version: saved.slice(0, 36), text: saved.slice(36) }, origin);
  }
  if (req.method === "DELETE" && kind === "sync") {
    await redis(["DEL", key]);
    return reply(204, null, origin);
  }
  if (req.method !== "POST" && !(kind === "sync" && req.method === "PUT")) return fail(405, "Method not allowed.");
  const max = scores ? 384 : PART_CHARS;
  if (Number(req.headers.get("content-length")) > max) return fail(413, "Upload too large.");
  const text = await req.text();
  if (text.length > max) return fail(413, "Upload too large.");
  if (text.length < 38 || !BASE64URL.test(text)) return fail(400, "Expected sealed text.");
  if (scores) {
    const recorded = await redis(["EVAL", RECORD_SCORE, 2, key, results, text]);
    return recorded === 1 ? reply(204, null, origin) : expired();
  }
  const version = crypto.randomUUID();
  if (req.method === "POST") {
    const ttl = kind === "practice" ? PRACTICE_SECONDS : SYNC_SECONDS;
    const created = await redis(["SET", key, version + text, "EX", ttl, "NX"]);
    if (created !== "OK") return fail(409, "That code is in use. Please try again.");
    return reply(201, { version }, origin);
  }
  const prior = params.get("version") ?? "";
  if (!/^[a-f0-9-]{36}$/.test(prior)) return fail(400, "A sync version is required.");
  const changed = await redis(["EVAL", UPDATE_SLOT, 1, key, prior, version + text, SYNC_SECONDS]);
  if (changed !== 1) return fail(409, "The cloud copy changed. Sync again to merge the latest edits.");
  return reply(200, { version }, origin);
}

export default async function handler(req: Request): Promise<Response> {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return reply(204, null, origin);
  const params = new URL(req.url).searchParams;
  const configured = !!relayStore();
  if (req.method === "GET" && params.has("availability")) {
    return reply(200, { configured }, origin);
  }
  if (!configured) {
    const feature = params.get("slot") === "practice" ? "Practice sharing" :
      params.get("slot") === "sync" ? "Cloud sync" : "Sending between devices";
    return reply(503, { error: feature + " isn't set up on this server." }, origin);
  }
  if (params.has("slot")) {
    try {
      return await cloudSlot(req, params, origin);
    } catch {
      return reply(502, { error: "The relay couldn't be reached. Try again." }, origin);
    }
  }
  const id = params.get("id") ?? "";
  if (!ID.test(id)) return reply(400, { error: "That transfer id isn't valid." }, origin);

  try {
    switch (req.method) {
      case "POST": {
        const parts = intParam(params.get("parts"));
        const size = intParam(params.get("size"));
        if (!(parts >= 1 && parts <= MAX_PARTS) || !(size >= 1 && size <= parts * PART_CHARS)) {
          return reply(413, { error: "That notebook is too large to send this way." }, origin);
        }
        if (!(await withinBudget(req, "create", CREATES_PER_HOUR))) {
          return reply(429, { error: "Too many transfers from this network. Try again within the hour." }, origin);
        }
        const meta: Meta = { parts, size };
        const created = await redis(["SET", metaKey(id), JSON.stringify(meta), "EX", TTL_S, "NX"]);
        if (created !== "OK") return reply(409, { error: "That transfer id is taken." }, origin);
        return reply(201, { expiresAt: Date.now() + TTL_S * 1000 }, origin);
      }

      case "PUT": {
        const part = intParam(params.get("part"));
        const meta = await readMeta(id);
        if (!meta) return reply(404, { error: "This transfer has expired." }, origin);
        if (!(part >= 0 && part < meta.parts)) return reply(400, { error: "No such part." }, origin);
        if (Number(req.headers.get("content-length") ?? 0) > PART_CHARS) {
          return reply(413, { error: "That part is too large." }, origin);
        }
        if (!(await withinBudget(req, "upload", UPLOADS_PER_HOUR))) {
          return reply(429, { error: "Too many uploads from this network. Try again within the hour." }, origin);
        }
        const text = await req.text();
        if (text.length > PART_CHARS) return reply(413, { error: "That part is too large." }, origin);
        if (!BASE64URL.test(text)) return reply(400, { error: "Parts are sealed text." }, origin);
        const stored = await redis(["SET", partKey(id, part), text, "EX", TTL_S, "NX"]);
        // A retry of a part that already landed is a success, not a conflict.
        if (stored !== "OK" && (await redis(["GET", partKey(id, part)])) !== text) {
          return reply(409, { error: "That part was already sent." }, origin);
        }
        return reply(200, { received: await storedParts(id, meta), parts: meta.parts }, origin);
      }

      case "GET": {
        if (!(await withinBudget(req, "read", READS_PER_HOUR))) {
          return reply(429, { error: "Too many requests from this network. Try again within the hour." }, origin);
        }
        const meta = await readMeta(id);
        if (!meta) return reply(404, { error: "This code has expired or was already used." }, origin);
        const partParam = params.get("part");
        if (partParam === null) {
          const ready = (await storedParts(id, meta)) >= meta.parts;
          return reply(200, { parts: meta.parts, size: meta.size, ready }, origin);
        }
        const part = intParam(partParam);
        if (!(part >= 0 && part < meta.parts)) return reply(400, { error: "No such part." }, origin);
        const text = await redis(["GET", partKey(id, part)]);
        if (typeof text !== "string") return reply(404, { error: "That part hasn't arrived yet." }, origin);
        return reply(200, text, origin, "text/plain; charset=utf-8");
      }

      case "DELETE": {
        const meta = await readMeta(id);
        await redis(["DEL", metaKey(id), ...partKeys(id, meta?.parts ?? 0)]);
        return reply(204, null, origin);
      }

      default:
        return reply(405, { error: "Method not allowed" }, origin);
    }
  } catch (err) {
    console.error("Relay error:", err);
    return reply(502, { error: "The relay couldn't be reached. Try again." }, origin);
  }
}
