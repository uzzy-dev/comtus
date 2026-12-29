import { afterEach, beforeEach, expect, it, vi } from "vitest";
import handler from "./anthropic";

const origin = "https://www.comtus-ai.xyz";
const ip = "192.0.2.1";
const redis = "https://trial.example";
const device = "a".repeat(32);
const question = "What does active recall mean?";
const excerpts = ["Practice retrieving an answer."];
const invite = "b".repeat(24);
const content = [{ type: "text", text: "Recall is retrieval." }];
function ask(extra = {}, headers = {}) {
  return handler(new Request(origin + "/api/anthropic?p=trial", {
    method: "POST",
    headers: { origin, "x-real-ip": ip, ...headers },
    body: JSON.stringify({ device, question, excerpts, invite, ...extra }),
  }));
}

const network = vi.fn<typeof fetch>();
beforeEach(() => {
  vi.stubEnv("TRIAL_BUDGET_CENTS", "105");
  vi.stubEnv("HOSTED_PROXY_OFF", "0");
  vi.stubEnv("HOSTED_MODELS", "claude-sonnet-5-5");
  vi.stubEnv("PASS_SIGNING_SECRET", "test");
  vi.stubEnv("ANTHROPIC_HOSTED_KEY", "test");
  vi.stubEnv("UPSTASH_REDIS_REST_URL", redis);
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "test");
  vi.stubGlobal("fetch", network);
});
afterEach(() => {
  network.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it.each(["", "NaN", "9", "10.2", "-100"])("disables the trial for an invalid campaign budget %s", async (budget) => {
  vi.stubEnv("TRIAL_BUDGET_CENTS", budget);
  expect((await ask()).status).toBe(503);
  expect(network).not.toHaveBeenCalled();
});

it("requires a trusted network, allowed origin and bounded text-only excerpts", async () => {
  expect((await ask({}, { origin: "https://example.com" })).status).toBe(403);
  expect((await ask({}, { "x-real-ip": "" })).status).toBe(403);
  for (const extra of [{ device: "" }, { excerpts: [] }, { excerpts: ["x".repeat(33000)] }, { excerpts: [{}] }, { question: "q".repeat(801) }]) {
    expect((await ask(extra)).status).toBe(400);
  }
  expect(network).not.toHaveBeenCalled();
});

it.each([[0, 429], [-1, 503], [6, 503], [1.1, 503], [null, 503]])("fails closed on reservation %s", async (result, status) => {
  network.mockResolvedValueOnce(Response.json({ result }));
  expect((await ask()).status).toBe(status);
  expect(network).toHaveBeenCalledTimes(1);
  expect(network.mock.calls[0][0]).toBe(redis);
});

it("reserves once, constructs a limited provider request and records referrals only on success", async () => {
  network.mockResolvedValueOnce(Response.json({ result: 3 }))
    .mockResolvedValueOnce(Response.json({ content }))
    .mockResolvedValueOnce(Response.json({ result: 1 }));
  const response = await ask({ model: "untrusted", tools: ["untrusted"], max_tokens: 10000 });
  const data = await response.json();
  expect(data).toEqual({ content, remaining: 2, invite: expect.stringMatching(/^[a-f0-9]{24}$/) });
  const payloads = network.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
  expect(payloads[0]).toEqual(["EVAL", expect.any(String), 4, "trial:used:" + data.invite, expect.stringMatching(/^trial:net:/), "trial:bonus:" + data.invite, "trial:total", "10"]);
  expect(payloads[1]).toMatchObject({ model: "claude-sonnet-5-5", max_tokens: 640 });
  expect(payloads[1]).not.toHaveProperty("tools");
  expect(payloads[1].messages[0].content[0].source.data).toBe(excerpts[0]);
  expect(payloads[2]).toContain("trial:bonus:" + invite);
  for (const value of [ip, device, question, ...excerpts]) {
    expect(JSON.stringify([payloads[0], payloads[2]])).not.toContain(value);
  }
});

it("never awards a bonus on an upstream failure or automatically repeats a paid attempt", async () => {
  network.mockResolvedValueOnce(Response.json({ result: 1 })).mockRejectedValueOnce(new Error("offline"));
  expect((await ask()).status).toBe(503);
  expect(network).toHaveBeenCalledTimes(2);
});

it("returns a successful answer if recording referral progress fails", async () => {
  network.mockResolvedValueOnce(Response.json({ result: 1 }))
    .mockResolvedValueOnce(Response.json({ content }))
    .mockRejectedValueOnce(new Error("unavailable"));
  expect(await (await ask()).json()).toEqual({ content, remaining: 0 });
});
