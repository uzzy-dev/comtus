import { createHmac } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import handler from "./openai";

const SECRET = "test-signing-secret";
const UPSTASH = "https://test-upstash.example";
const HOSTED_KEY = "sk-openai-test-hosted-key";

function b64url(s: string): string {
  return Buffer.from(s).toString("base64url");
}

function signPass(payload: Record<string, unknown>): string {
  const payloadB64 = b64url(JSON.stringify({ q: 200, e: Math.floor(Date.now() / 1000) + 3600, ...payload }));
  const sig = createHmac("sha256", SECRET).update(payloadB64).digest("hex");
  return `comtus-pass-v1.${payloadB64}.${sig}`;
}

function proxyReq(body: object, pass?: string): Request {
  const headers: Record<string, string> = {
    origin: "http://127.0.0.1:5199",
    "content-type": "application/json",
  };
  if (pass) headers.authorization = `Bearer ${pass}`;
  return new Request("http://localhost:3000/api/openai?p=v1/chat/completions", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

function creditFetch(opts: { incrByResult?: number; upstream?: Response } = {}) {
  return vi.fn(async (input: string | URL | Request) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.includes("/incr/ipthrottle:")) return new Response(JSON.stringify({ result: 1 }));
    if (url.includes("/get/passdeny:")) return new Response(JSON.stringify({ result: null }), { status: 200 });
    const incr = url.match(/\/incrby\/[^/]+\/(\d+)$/);
    if (incr) return new Response(JSON.stringify({ result: opts.incrByResult ?? Number(incr[1]) }), { status: 200 });
    if (url.includes("/decrby/") || url.includes("/expireat/")) return new Response(JSON.stringify({ result: 1 }), { status: 200 });
    if (url.startsWith("https://api.openai.com")) {
      return opts.upstream ?? new Response(JSON.stringify({
        choices: [{ message: { content: "ok" } }],
        usage: { prompt_tokens: 10, completion_tokens: 4 },
      }), { status: 200, headers: { "content-type": "application/json" } });
    }
    return new Response("{}", { status: 200 });
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function withProxyEnv() {
  vi.stubEnv("PASS_SIGNING_SECRET", SECRET);
  vi.stubEnv("UPSTASH_REDIS_REST_URL", UPSTASH);
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "token");
  vi.stubEnv("OPENAI_HOSTED_KEY", HOSTED_KEY);
  vi.stubEnv("HOSTED_PROXY_OFF", "0");
}

it("rejects a missing OpenAI hosted key without spending the pass", async () => {
  withProxyEnv();
  vi.stubEnv("OPENAI_HOSTED_KEY", "");
  const fetchMock = creditFetch();
  vi.stubGlobal("fetch", fetchMock);
  const res = await handler(proxyReq({ model: "gpt-6.3-astra", messages: [{ role: "user", content: "hi" }] }, signPass({ j: "nokey", v: 3, c: 5_000_000_000, e: undefined })));
  expect(res.status).toBe(503);
  expect(fetchMock).not.toHaveBeenCalled();
});

it("blocks models outside the Astra allowlist", async () => {
  withProxyEnv();
  vi.stubGlobal("fetch", creditFetch());
  const res = await handler(proxyReq({ model: "gpt-6.2-sol", messages: [{ role: "user", content: "hi" }] }, signPass({ j: "modcheck", v: 3, c: 5_000_000_000, e: undefined })));
  expect(res.status).toBe(403);
});

it("forwards Astra with max_completion_tokens and the server key", async () => {
  withProxyEnv();
  const fetchMock = creditFetch();
  vi.stubGlobal("fetch", fetchMock);
  const res = await handler(proxyReq({
    model: "gpt-6.3-astra",
    max_tokens: 999999,
    messages: [{ role: "user", content: "hi" }],
  }, signPass({ j: "forward", v: 3, c: 5_000_000_000, e: undefined })));
  expect(res.status).toBe(200);
  const upstream = fetchMock.mock.calls.find((call) => String(call[0]).startsWith("https://api.openai.com")) as
    | [unknown, RequestInit]
    | undefined;
  const forwarded = JSON.parse(String(upstream?.[1].body));
  expect(forwarded.model).toBe("gpt-6.3-astra");
  expect(forwarded.max_completion_tokens).toBe(16000);
  expect(forwarded.max_tokens).toBeUndefined();
  expect(upstream?.[1].headers).toMatchObject({ authorization: `Bearer ${HOSTED_KEY}` });
});

it("refunds the reservation when OpenAI cannot be reached", async () => {
  withProxyEnv();
  const fetchMock = creditFetch();
  fetchMock.mockImplementation(async (input: string | URL | Request) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.startsWith("https://api.openai.com")) throw new Error("offline");
    return creditFetch()(input);
  });
  vi.stubGlobal("fetch", fetchMock);
  const res = await handler(proxyReq({
    model: "gpt-6.3-astra",
    messages: [{ role: "user", content: "hi" }],
  }, signPass({ j: "down", v: 3, c: 5_000_000_000, e: undefined })));
  expect(res.status).toBe(502);
  expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/decrby/credit:down/"))).toBe(true);
});
