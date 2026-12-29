import "fake-indexeddb/auto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import relay from "../../api/relay";
import { createSync, syncNotebook } from "./cloudSync";
import { groupScores, readSlot, removeCloudCopy, sealScore, submitScore, writeSlot } from "./cloudSlot";
import { db } from "./db";
import { loadPractice, makePractice, parsePractice, publishPractice } from "./sharedPractice";
import { formatCode, seal, unseal } from "./transfer";
import type { Generation } from "./types";

const store = new Map<string, string>();
const requests: string[] = [];
const redisUrl = "https://redis.test";
const origin = "https://www.comtus-ai.xyz";

beforeEach(async () => {
  vi.stubEnv("VITE_API_ORIGIN", origin);
  vi.stubEnv("UPSTASH_REDIS_REST_URL", redisUrl);
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "test");
  store.clear();
  requests.length = 0;
  await Promise.all(db.tables.map((table) => table.clear()));
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    requests.push(url, JSON.stringify(init));
    if (url !== redisUrl) return relay(new Request(url, init));
    const [cmd, key, ...args] = JSON.parse(String(init.body)) as string[];
    let result: unknown = null;
    if (cmd === "INCR") result = 1;
    if (cmd === "GET") result = store.get(key) ?? null;
    if (cmd === "DEL") result = Number(store.delete(key));
    if (cmd === "SET" && !store.has(key)) {
      store.set(key, args[0]);
      result = "OK";
    }
    if (cmd === "EVAL") {
      const [count, target, check, value] = args;
      const current = store.get(target);
      if (Number(count) === 1) {
        result = Number(current?.slice(0, 36) === check);
        if (result) store.set(target, value);
      } else if (current) {
        const values = new Set([value, ...(store.get(check) ?? "").split(",")]);
        store.set(check, Array.from(values).join(","));
        result = 1;
      }
    }
    return Response.json({ result });
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const deck: Generation = {
  id: "private-id", notebookId: "nb", title: "Cells", kind: "flashcards", createdAt: 1,
  payload: { cards: [{ id: "hidden", front: "Cells have {{c1::DNA}}.", back: "Biology", sourceHint: "private" }] },
};

it("downloads without uploading, then merges both directions and rejects stale clients", async () => {
  await db.notebooks.add({ id: "nb", name: "Secret subject", updatedAt: 1, createdAt: 1 });
  await db.generations.add(deck);
  const { code } = await createSync("nb");
  const snapshot = await readSlot("sync", code);
  expect(requests.join("")).not.toContain("Secret subject");
  expect(requests.join("")).not.toContain(code.slice(24));
  await db.generations.clear();
  await db.notebooks.update("nb", { name: "Device B", updatedAt: 2 });
  await syncNotebook(formatCode(code));
  expect(await db.generations.get(deck.id)).toEqual(deck);
  expect((await readSlot("sync", code)).plain).not.toContain("Device B");
  await syncNotebook(code, "nb");
  await expect(writeSlot("sync", code, snapshot.plain, snapshot.version)).rejects.toThrow(/changed/);
  expect((await readSlot("sync", code)).plain).toContain("Device B");
  await expect(syncNotebook(code, "other")).rejects.toThrow(/different/);
  await expect(syncNotebook(code, "nb", true)).rejects.toThrow(/stopped/);
  await removeCloudCopy(code);
  await expect(syncNotebook(code, "nb")).rejects.toThrow(/expired/);
  expect(await db.generations.get(deck.id)).toEqual(deck);
});

it("creates a reusable practice snapshot and idempotent, voluntary encrypted group results", async () => {
  vi.stubEnv("VITE_API_ORIGIN", "https://comtus-ai.vercel.app");
  const link = new URL(await publishPractice(deck));
  expect(link.origin).toBe(origin);
  expect(link.pathname).toBe("/practice");
  const { code, practice } = await loadPractice(link.hash);
  expect(await loadPractice(link.hash)).toEqual({ code, practice });
  expect(requests.join("")).not.toContain(code.slice(24));
  expect(requests.join("")).not.toContain("Biology");
  expect(JSON.stringify(practice)).not.toContain("private");
  expect(practice.items[0].front).not.toContain("DNA");
  expect(practice.items[0].back).toContain("DNA");
  await expect(readSlot("sync", code)).rejects.toThrow(/expired/);
  await expect(writeSlot("practice", code, "other")).rejects.toThrow(/in use/);
  expect(await groupScores(code, 1)).toEqual([]);
  const result = await sealScore(code, 1);
  await submitScore(code, result);
  await submitScore(code, result);
  await submitScore(code, await sealScore(code, 900));
  await submitScore(code, "A".repeat(50));
  expect(await groupScores(code, 1)).toEqual([1]);
});

it("projects quiz content and rejects malformed choices, graphs, oversized expansions and bad links", async () => {
  const question = { format: "mcq", stem: "Red?", options: ["yes", "no"], answerIndex: 1, rationale: "Blue.", sourceHint: "secret" };
  const quiz = makePractice({ ...deck, kind: "quiz", payload: { questions: [question] } });
  expect(quiz.items[0]).toEqual({ front: "Red?", options: ["yes", "no"], correct: 1, back: "no\n\nBlue." });
  expect(() => parsePractice({ ...quiz, items: [{ ...quiz.items[0], correct: -1 }] })).toThrow();
  expect(() => parsePractice({ ...quiz, items: [{ ...quiz.items[0], graph: {} }] })).toThrow();
  await expect(loadPractice("#study=bad")).rejects.toThrow();
  await expect(unseal(await seal("a".repeat(50000), "x"), "x", 100)).rejects.toThrow(/too large/);
});

it.each(["sync", "practice"])("accepts same-origin %s writes on a preview and rejects sibling deployments", async (slot) => {
  const preview = "https://comtus-preview.vercel.app";
  const post = (from: string) => relay(new Request(preview + "/api/relay?slot=" + slot, {
    method: "POST", body: "a".repeat(40), headers: { origin: from, "x-comtus-slot": "A".repeat(24) },
  }));
  expect((await post("https://other-preview.vercel.app")).status).toBe(403);
  expect((await post("null")).status).toBe(403);
  const created = await post(preview);
  expect(created.status).toBe(201);
  expect(created.headers.get("access-control-allow-origin")).toBeNull();
});

it("checks origin, slot capabilities, size and immutable practice links", async () => {
  const call = async (method: string, body = "", host = origin, token = "A".repeat(24)) =>
    relay(new Request(origin + "/api/relay?slot=practice", {
      method, body: body || undefined, headers: { origin: host, "x-comtus-slot": token },
    }));
  expect((await call("GET", "", "https://other.test")).status).toBe(403);
  expect((await call("GET", "", origin, "bad")).status).toBe(400);
  expect((await call("POST", "a".repeat(700001))).status).toBe(413);
  expect((await call("POST", "a".repeat(40))).status).toBe(201);
  expect((await call("PUT", "b".repeat(40))).status).toBe(405);
  expect((await call("DELETE")).status).toBe(405);
});
