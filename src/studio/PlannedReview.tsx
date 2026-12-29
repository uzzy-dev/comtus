import { useState } from "react";
import type { Generation } from "../lib/types";
import { Button } from "../ui";
import { FlashcardsView } from "./generators/FlashcardReview";

export interface PlannedSession {
  id: string;
  kind: "learn" | "review";
  batches: { gen: Generation; ids: string[] }[];
}

/** Keep each deck's real ID when writing progress, even for identical card IDs. */
export default function PlannedReview({ session, onDone }: { session: PlannedSession; onDone: () => void }) {
  const [index, setIndex] = useState(0);
  const batch = session.batches[index];
  if (!batch) return (
    <div className="space-y-3">
      <p role="status">Session complete.</p>
      <Button onClick={onDone}>Back to my plan</Button>
    </div>
  );
  return (
    <>
      <p className="mb-3 text-small text-muted" aria-live="polite">
        Deck {index + 1} of {session.batches.length} / {batch.gen.title}
      </p>
      <FlashcardsView key={batch.gen.id} gen={batch.gen} notebookId={batch.gen.notebookId}
        plannedIds={batch.ids} plannedKind={session.kind} onComplete={() => setIndex(index + 1)} />
    </>
  );
}
