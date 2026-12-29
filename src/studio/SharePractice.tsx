import { useState } from "react";
import { ShareNetwork } from "@phosphor-icons/react";
import { ICON } from "../ui/iconScale";
import { publishPractice } from "../lib/sharedPractice";
import type { Generation } from "../lib/types";
import { Button, Dialog, Input } from "../ui";
import RelayAvailability from "./RelayAvailability";

export default function SharePractice({ generation }: { generation: Generation }) {
  if (!["quiz", "exam", "flashcards"].includes(generation.kind)) return null;
  return <ShareDialog key={generation.id} generation={generation} />;
}

function ShareDialog({ generation }: { generation: Generation }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  async function share() {
    setError("");
    setBusy(true);
    try {
      setLink(await publishPractice(generation));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create the link.");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <Button size="sm" variant="ghost" title="Share practice" aria-label="Share practice" onClick={() => setOpen(true)}>
      <ShareNetwork size={ICON.md} aria-hidden="true" />
      <span className="hidden sm:inline">Share</span>
    </Button>
    <Dialog title="Practice together" open={open} onClose={() => setOpen(false)}>
      <div className="space-y-4 text-body text-muted">
        {link ? <>
          <Input aria-label="Study link" readOnly value={link} onFocus={(event) => event.target.select()} />
          <div className="flex flex-wrap gap-3">
            <Button onClick={async () => {
              try {
                await navigator.clipboard.writeText(link);
                setCopied(true);
                setError("");
              } catch {
                setError("Select the link above and copy it manually.");
              }
            }}>{copied ? "Link copied" : "Copy link"}</Button>
            <Button variant="ghost" onClick={() => {
              setLink("");
              setError("");
              setCopied(false);
            }}>Start a new group</Button>
          </div>
          <p className="text-small">Open this link yourself to practice or see the group average. It contains a snapshot taken when the link was created.</p>
        </> : open && <RelayAvailability fallback="To share a file instead, close this window and choose Download.">
          <p>Anyone with this link can see the title, questions or cards, diagrams and answers in “{generation.title}”. Check for private material before sharing.</p>
          <p>The encrypted set expires in seven days. Classmates can choose to compare scores. Your notebook and results stay private.</p>
          <Button loading={busy} onClick={() => void share()}>Create study link</Button>
        </RelayAvailability>}
        {error && <p role="alert" className="text-rust">{error}</p>}
      </div>
    </Dialog>
  </>;
}
