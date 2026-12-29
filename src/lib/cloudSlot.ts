import { newTransferCode, PART_CHARS, relayOrigin, seal, TransferError, unseal } from "./transfer";

export type Slot = "practice" | "sync";

// Two independent random strings. Only the first half authorizes the relay.
// Prefixing the HKDF input isolates shared practice, results and private sync.
export const newCode = () => newTransferCode() + newTransferCode();

export function parseCode(input: string) {
  const code = input.toUpperCase().replace(/[\s-]/g, "");
  if (!/^[0-9A-HJKMNP-TV-Z]{48}$/.test(code)) throw new TransferError("Check the code and try again.");
  return code;
}

const limit = (slot: Slot) => slot === "sync" ? 16 * 1024 * 1024 : 1024 * 1024;
const key = (slot: Slot | "score", code: string) => `${slot}:${code}`;

export function cloudOrigin() {
  const origin = relayOrigin();
  // Older desktop builds use the deployment alias. Avoid cross-origin
  // redirects with the private slot header, and publish canonical links.
  return origin === "https://comtus-ai.vercel.app" ? "https://www.comtus-ai.xyz" : origin;
}

async function request(slot: Slot, code: string, method: string, query = "", body?: string) {
  const res = await fetch(`${cloudOrigin()}/api/relay?slot=${slot}${query}`, {
    method, body, redirect: "error", cache: "no-store",
    headers: { "x-comtus-slot": parseCode(code).slice(0, 24) },
  }).catch(() => { throw new TransferError("The relay is offline. Please try again."); });
  if (!res.ok) {
    const error = await res.json().catch(() => null);
    throw new TransferError(typeof error?.error === "string" ? error.error : "The relay could not complete the request.");
  }
  if (res.status === 204) return null;
  return res.json().catch(() => { throw new TransferError("The relay is unavailable on this server."); });
}

export async function writeSlot(slot: Slot, code: string, plain: string, version?: string) {
  const tooLarge = () => new TransferError("Too large for the relay. Try a smaller notebook or study set.");
  if (new TextEncoder().encode(plain).length > limit(slot)) throw tooLarge();
  const text = await seal(plain, key(slot, code));
  if (text.length > PART_CHARS) throw tooLarge();
  const result = await request(slot, code, version ? "PUT" : "POST", version ? "&version=" + encodeURIComponent(version) : "", text);
  if (!result?.version) throw new TransferError("The upload was not confirmed.");
}

export async function readSlot(slot: Slot, code: string) {
  const data = await request(slot, code, "GET");
  if (!data || typeof data.version !== "string" || !/^[a-f0-9-]{36}$/.test(data.version) ||
    typeof data.text !== "string" || data.text.length > PART_CHARS) throw new TransferError("Invalid relay response.");
  return { version: data.version as string, plain: await unseal(data.text, key(slot, code), limit(slot)) };
}

export const removeCloudCopy = (code: string) => request("sync", code, "DELETE");

export const submitScore = (code: string, sealedScore: string) =>
  request("practice", code, "POST", "&scores", sealedScore);

export const sealScore = (code: string, score: number) => seal(String(score), key("score", code));

export async function groupScores(code: string, total: number) {
  const entries: unknown = await request("practice", code, "GET", "&scores");
  if (!Array.isArray(entries) || entries.length > 100) throw new TransferError("Invalid group results.");
  const values = await Promise.all(entries.map(async (text) => {
    if (typeof text !== "string" || text.length > 384) return NaN;
    // A malformed submission should not hide everyone else's results.
    const value = await unseal(text, key("score", code), 8).catch(() => "");
    return /^\d+$/.test(value) ? Number(value) : NaN;
  }));
  return values.filter((value) => value >= 0 && value <= total);
}
