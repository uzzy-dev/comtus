import { useEffect, useState } from "react";
import { removeCloudCopy } from "../lib/cloudSlot";
import { createSync, lastSyncStatus, readPairing, rememberPairing, SYNC_STATUS, syncNotebook } from "../lib/cloudSync";
import { formatCode } from "../lib/transfer";
import { Button, Input } from "../ui";
import RelayAvailability from "./RelayAvailability";

interface Props {
  notebooks: { id: string; name: string }[];
  refresh: () => void;
}

export default function CloudSyncPanel({ notebooks, refresh }: Props) {
  const [saved, setSaved] = useState(readPairing);
  const [pair, setPair] = useState(saved);
  const [id, setId] = useState("");
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState(lastSyncStatus);
  const [show, setShow] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const automatic = !!saved && saved.code === pair?.code;
  const name = notebooks.find((item) => item.id === pair?.notebookId)?.name;

  useEffect(() => {
    const update = (event: Event) => {
      const current = readPairing();
      setSaved(current);
      if (event instanceof StorageEvent && event.key === "comtus-auto-sync-v1") {
        setPair(current);
        setShow(false);
        setConfirmRemove(false);
        setMessage("");
      }
      if (event instanceof CustomEvent && event.detail) setMessage(event.detail);
    };
    window.addEventListener(SYNC_STATUS, update);
    window.addEventListener("storage", update);
    return () => {
      window.removeEventListener(SYNC_STATUS, update);
      window.removeEventListener("storage", update);
    };
  }, []);

  async function run(work: () => Promise<string>) {
    setBusy(true);
    setError("");
    setMessage("");
    setConfirmRemove(false);
    try {
      setMessage(await work());
      refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sync failed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="mt-4 border-t border-hairline pt-3 text-small text-muted" open={automatic || undefined}
      onToggle={(event) => setExpanded(event.currentTarget.open)}>
      <summary className="cursor-pointer font-medium text-ink">Encrypted cloud sync{automatic && " (on)"}</summary>
      <fieldset disabled={busy} className="mt-3 min-w-0 space-y-3">
        <p>Sync one notebook, including sources, chats and progress. The encrypted copy expires 30 days after its last upload. Newer edits win. Deletions stay local, so removed items can return.</p>
        <p>Use codes only between your own devices. Anyone with a code can read, change or remove the cloud copy.</p>
        {pair ? (
          <>
            <strong className="block break-words text-ink">{name ?? "Paired notebook"}</strong>
            <Button size="sm" variant="secondary" onClick={() => setShow(!show)}>
              {show ? "Hide private code" : "Show private code"}
            </Button>
            {show && <p className="select-all break-all font-mono text-ink">{formatCode(pair.code)}</p>}
            <p>Save this code privately. On your other device, enter it below Encrypted cloud sync. Only Sync now and automatic sync upload your local changes.</p>
            <label className="flex items-start gap-2">
              <input className="mt-1" type="checkbox" checked={automatic} disabled={!!saved && !automatic}
                onChange={() => void run(async () => {
                  rememberPairing(automatic ? null : pair);
                  return automatic ? "Code forgotten on this device." : "Automatic sync enabled.";
                })} />
              Store the code here and sync every five minutes while your desk is visible.
            </label>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => void run(async () => {
                await syncNotebook(pair.code, pair.notebookId);
                return "Notebook synced.";
              })}>Sync now</Button>
              {!automatic && <Button size="sm" variant="ghost" onClick={() => {
                setPair(saved);
                setShow(false);
                setConfirmRemove(false);
                setMessage("");
                setError("");
              }}>Close pairing</Button>}
              <Button size="sm" variant="ghost" onClick={() => setConfirmRemove(!confirmRemove)}>
                {confirmRemove ? "Cancel removal" : "Remove cloud copy"}
              </Button>
            </div>
            {confirmRemove && <Button variant="danger" size="sm" onClick={() => void run(async () => {
              if (automatic) rememberPairing(null);
              await removeCloudCopy(pair.code);
              setPair(null);
              setShow(false);
              return "Cloud copy removed. Local copies are unchanged.";
            })}>Permanently remove cloud copy</Button>}
          </>
        ) : expanded && (
          <RelayAvailability fallback="To move one notebook, open it and choose Export notebook from Notebook actions.">
            {notebooks.length > 0 && <>
              <select aria-label="Notebook to sync" className="block w-full rounded-[var(--radius-field)] border border-hairline bg-surface p-2 text-ink"
                value={id} onChange={(event) => setId(event.target.value)}>
                <option value="">Choose a notebook</option>
                {notebooks.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
              <Button size="sm" disabled={!id} onClick={() => void run(async () => {
                setPair(await createSync(id));
                setShow(true);
                setInput("");
                return "Cloud copy created. Save the private code before closing.";
              })}>Create encrypted copy</Button>
            </>}
            <Input type="password" autoComplete="off" aria-label="Private sync code" placeholder="Private code from your other device"
              value={input} onChange={(event) => setInput(event.target.value)} />
            <Button size="sm" variant="secondary" disabled={!input.trim()} onClick={() => void run(async () => {
              setPair(await syncNotebook(input));
              setInput("");
              setShow(false);
              return "Cloud copy merged into this device.";
            })}>Download and merge</Button>
          </RelayAvailability>
        )}
      </fieldset>
      {error && <p className="mt-2 text-rust" role="alert">{error}</p>}
      <p className="mt-2" role="status">{busy ? "Contacting the relay…" : message}</p>
    </details>
  );
}
