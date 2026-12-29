import { NOTEBOOK_SYNCED, notifyWorkSaved } from "./activity";
import { buildNotebookPayload, parseBackupPayload, validateBackupPayload } from "./backup";
import { newCode, parseCode, readSlot, writeSlot } from "./cloudSlot";
import { db } from "./db";
import { mergeNotebookPayload } from "./notebookMerge";
import { TransferError } from "./transfer";

export interface Pairing {
  notebookId: string;
  code: string;
}

const PREF = "comtus-auto-sync-v1";
export const SYNC_STATUS = "comtus-sync-status";
let latestStatus = "";
export const lastSyncStatus = () => latestStatus;

export function setSyncStatus(message: string) {
  latestStatus = message;
  window.dispatchEvent(new CustomEvent(SYNC_STATUS, { detail: message }));
}

export function readPairing(): Pairing | null {
  try {
    const data = JSON.parse(localStorage.getItem(PREF) ?? "null");
    if (typeof data?.notebookId === "string") return { notebookId: data.notebookId, code: parseCode(data.code) };
  } catch {
    // Corrupt preferences or blocked storage must never start a sync.
  }
  return null;
}

export function rememberPairing(pair: Pairing | null) {
  if (pair) localStorage.setItem(PREF, JSON.stringify(pair));
  else localStorage.removeItem(PREF);
  setSyncStatus("");
}

async function snapshot(id: string) {
  const payload = await db.transaction("r", db.tables, () => buildNotebookPayload(id));
  delete payload.data?.chunks;
  validateBackupPayload(payload);
  return JSON.stringify(payload);
}

export async function createSync(notebookId: string): Promise<Pairing> {
  const code = newCode();
  await writeSlot("sync", code, await snapshot(notebookId));
  return { notebookId, code };
}

// A pasted code is download-only on first use. Uploading to it requires
// explicit consent, since a sender could deliberately supply a known id.
export async function syncNotebook(input: string, expectedId?: string, automatic = false): Promise<Pairing> {
  const code = parseCode(input);
  const { version, plain } = await readSlot("sync", code);
  const payload = parseBackupPayload(plain);
  const notebook = payload.data?.notebooks?.[0] as { id: string } | undefined;
  if (payload.scope !== "notebook" || !notebook || (expectedId && notebook.id !== expectedId)) {
    throw new TransferError("This code belongs to a different notebook.");
  }
  const notebookId = notebook.id;
  const ensureEnabled = () => {
    if (automatic && readPairing()?.code !== code) throw new TransferError("Automatic sync stopped.");
  };
  ensureEnabled();
  const merged = await db.transaction("rw", db.tables, async () => {
    if (expectedId && !await db.notebooks.get(notebookId)) throw new TransferError("Notebook no longer on this device.");
    ensureEnabled();
    return mergeNotebookPayload(payload);
  });
  if (merged.added || merged.updated) {
    notifyWorkSaved(notebookId);
    if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(NOTEBOOK_SYNCED, { detail: notebookId }));
  }
  if (expectedId) {
    const local = await snapshot(notebookId);
    ensureEnabled();
    await writeSlot("sync", code, local, version);
  }
  return { notebookId, code };
}
