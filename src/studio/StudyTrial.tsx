import { useState } from "react";
import { invitationLink, type TrialStatus } from "../lib/trial";
import { Button } from "../ui";

export default function StudyTrial({ status, busy, draft, onAsk }: {
  status?: TrialStatus;
  busy: boolean;
  draft: string;
  onAsk: (question: string) => void;
}) {
  const [copyState, setCopyState] = useState("");
  const copyInvite = async (code: string) => {
    try {
      await navigator.clipboard.writeText(invitationLink(code));
      setCopyState("Invite link copied. Your notebook stays private.");
    } catch {
      setCopyState("Could not copy the link. Allow clipboard access and try again.");
    }
  };
  const question = draft.trim();
  const invite = status?.invite;
  return (
    <section aria-label="Study trial" className="max-h-[30%] shrink-0 space-y-1 overflow-y-auto px-5 py-2 text-small">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          disabled={busy}
          variant="secondary"
          onClick={() => onAsk(question || "Summarize the main ideas in these excerpts, then ask me three short practice questions.")}
        >
          {question ? "Ask with free trial" : "Try a free summary and quiz"}
        </Button>
        {invite && (
          <Button variant="ghost" onClick={() => void copyInvite(invite)}>
            Copy invite link
          </Button>
        )}
      </div>
      <p className="text-muted" role="status">
        {status ? `${status.remaining} trial ${status.remaining === 1 ? "attempt" : "attempts"} left at last check. ` : "Up to 3 free attempts. "}
        Sends this prompt and selected source excerpts to Claude via Comtus. Network limits apply.
      </p>
      {status && (status.invite
        ? <p className="text-muted">Earn up to 2 extra attempts, one per new friend who gets a trial answer on a different network.</p>
        : <p role="alert">Invite tracking is temporarily unavailable.</p>)}
      {copyState && <p role="status">{copyState}</p>}
    </section>
  );
}
