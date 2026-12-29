import { useEffect, useId, useState } from "react";
import { CalendarBlank, PencilSimple } from "@phosphor-icons/react";
import { topicStanding } from "../lib/attempts";
import { reviewCards } from "../lib/cloze";
import { db } from "../lib/db";
import { daysUntil, examCountdown, examDateLabel, fromDateInput, setNotebookExam, toDateInput } from "../lib/exam";
import { progressId, startOfLocalDay } from "../lib/srs";
import { buildPlan, type PlanItem, type StudyPlan } from "../lib/studyPlan";
import type { FlashcardsPayload, Notebook } from "../lib/types";
import { Button, Dialog, Field, Input } from "../ui";
import type { PlannedSession } from "./PlannedReview";
import { ErrorNote } from "./ui";
import { ICON } from "../ui/iconScale";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * The exam date and today's plan, in the study tools pane. Without a date
 * it's one quiet line; with one, a few concrete things for today, worked
 * out fresh from what's due — never a tally of days missed.
 */
export default function ExamPlan({
  notebookId,
  version,
  onOpenDeck,
  onPractice,
  onMockExam,
}: {
  notebookId: string;
  /** Bump to re-read after studying. */
  version: number;
  onOpenDeck: (deck: PlannedSession) => void;
  onPractice: (topic?: string) => void;
  onMockExam: () => void;
}) {
  const [notebook, setNotebook] = useState<Notebook | null>(null);
  const [plan, setPlan] = useState<StudyPlan | null>(null);
  const [sessions, setSessions] = useState<Partial<Record<"learn" | "review", PlannedSession>>>({});
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [editing, setEditing] = useState(false);
  const [reload, setReload] = useState(0);
  const titleId = useId();

  useEffect(() => {
    let current = true;
    setStatus("loading");
    void (async () => {
      const nb = await db.notebooks.get(notebookId);
      if (!current) return;
      if (!nb?.examAt) {
        setNotebook(nb ?? null);
        setPlan(null);
        setStatus("ready");
        return;
      }
      const [gens, progress, attempts] = await Promise.all([
        db.generations.where("notebookId").equals(notebookId).toArray(),
        db.cardProgress.where("notebookId").equals(notebookId).toArray(),
        db.attempts.where("notebookId").equals(notebookId).toArray(),
      ]);
      if (!current) return;
      const deckRows = gens.filter((g) => g.kind === "flashcards");
      const now = Date.now();
      const decks = deckRows.map((g) => ({
        id: g.id,
        title: g.title,
        cards: reviewCards((g.payload as FlashcardsPayload)?.cards ?? []),
      }));
      const next = buildPlan({ now, examAt: nb.examAt, decks, progress, standing: topicStanding(attempts), attempts });
      const byCard = new Map(progress.map((row) => [row.id, row]));
      const sessions: Partial<Record<"learn" | "review", PlannedSession>> = {};
      for (const item of next.items) {
        if (item.kind !== "learn" && item.kind !== "review") continue;
        let left = item.kind === "learn" ? item.count : item.due;
        const batches = decks.map((deck, index) => ({
          gen: deckRows[index],
          ids: deck.cards.filter((card) => {
            const row = byCard.get(progressId(deck.id, card.id));
            return item.kind === "learn" ? !row : row && row.dueAt <= now;
          }).map((card) => card.id),
        })).sort((a, b) => b.ids.length - a.ids.length);
        for (const batch of batches) {
          batch.ids = batch.ids.slice(0, left);
          left -= batch.ids.length;
        }
        sessions[item.kind] = { id: item.deckId, kind: item.kind, batches: batches.filter((b) => b.ids.length) };
      }
      setSessions(sessions);
      setNotebook(nb);
      setPlan(next);
      setStatus("ready");
    })().catch(() => {
      if (current) setStatus("failed");
    });
    return () => {
      current = false;
    };
  }, [notebookId, version, reload]);

  if (status === "loading") return <p aria-live="polite" aria-busy="true" className="text-small text-muted">Checking your plan…</p>;
  if (status === "failed") return (
    <section className="exam-plan">
      <ErrorNote>Your study plan could not be loaded.</ErrorNote>
      <Button variant="ghost" size="sm" onClick={() => setReload((n) => n + 1)}>Retry</Button>
    </section>
  );
  if (!notebook) return null;

  const dialog = editing && (
    <ExamDateDialog
      open
      notebook={notebook}
      onClose={() => setEditing(false)}
      onSaved={() => {
        setEditing(false);
        setReload((n) => n + 1);
      }}
    />
  );

  if (!notebook.examAt) {
    return (
      <section className="exam-plan exam-plan-quiet" aria-label="Exam date">
        <CalendarBlank size={ICON.lg} aria-hidden="true" />
        <p>
          <strong>Exam coming up?</strong> Add the date and each day gets a short plan.
        </p>
        <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
          Add date
        </Button>
        {dialog}
      </section>
    );
  }

  const daysLeft = daysUntil(notebook.examAt);
  const what = notebook.examName?.trim() || "exam";

  if (daysLeft < 0) {
    return (
      <section className="exam-plan exam-plan-quiet" aria-label="Exam date">
        <CalendarBlank size={ICON.lg} aria-hidden="true" />
        <p>
          Your {what} was on {examDateLabel(notebook.examAt)}. Reviews are back on their usual schedule.
        </p>
        <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
          Set the next one
        </Button>
        {dialog}
      </section>
    );
  }

  return (
    <section className="exam-plan" aria-labelledby={titleId}>
      <div className="exam-plan-head">
        <div>
          <h3 id={titleId}>{examCountdown(notebook)}</h3>
          <p>{examDateLabel(notebook.examAt)}</p>
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="exam-plan-edit"
          aria-label="Change the exam date"
          title="Change the exam date"
          onClick={() => setEditing(true)}
        >
          <PencilSimple size={ICON.md} aria-hidden="true" />
        </Button>
      </div>

      {daysLeft === 0 && <p className="exam-plan-note">A light review is plenty today. The work is done.</p>}

      {plan && plan.items.length > 0 ? (
        <>
          {daysLeft > 0 && <p className="exam-plan-label">For today</p>}
          <ul className="exam-plan-list">
            {plan.items.map((item) => (
              <PlanRow
                key={item.kind}
                item={item}
                onDeck={() => {
                  if (item.kind !== "review" && item.kind !== "learn") return;
                  const session = sessions[item.kind];
                  if (session) onOpenDeck(session);
                }}
                onPractice={onPractice}
                onMockExam={onMockExam}
              />
            ))}
          </ul>
        </>
      ) : (
        daysLeft > 0 && <p className="exam-plan-note">Nothing is due today. Rest is part of remembering, too.</p>
      )}
      {dialog}
    </section>
  );
}

function PlanRow({
  item,
  onDeck,
  onPractice,
  onMockExam,
}: {
  item: PlanItem;
  onDeck: () => void;
  onPractice: (topic?: string) => void;
  onMockExam: () => void;
}) {
  let title: string;
  let detail: string;
  let action: string;
  let run: () => void;
  switch (item.kind) {
    case "review":
      title = `Review ${plural(item.due, "card")}`;
      detail = `About ${item.minutes} min${item.decks > 1 ? ` across ${item.decks} decks` : ` in ${item.deckTitle}`}`;
      action = "Review";
      run = onDeck;
      break;
    case "learn":
      title = `Learn ${plural(item.count, "new card")}`;
      detail = "Enough each day to see every card before the exam";
      action = "Start";
      run = onDeck;
      break;
    case "practice":
      title = `Practice ${item.topic}`;
      detail = `${item.percent}% in your recent answers`;
      action = "Practice";
      run = () => onPractice(item.topic);
      break;
    case "first-quiz":
      title = "Take a practice quiz";
      detail = "It shows which topics need the most time";
      action = "Start";
      run = () => onPractice();
      break;
    case "mock-exam":
      title = "Sit a timed mock exam";
      detail = "One this week shows how the real one will feel";
      action = "Start";
      run = onMockExam;
      break;
  }
  return (
    <li className="exam-plan-item" data-kind={item.kind}>
      <span className="exam-plan-copy">
        <strong>{title}</strong>
        <span>{detail}</span>
      </span>
      <Button variant="ghost" size="sm" onClick={run} aria-label={`${action}: ${title}`}>
        {action}
      </Button>
    </li>
  );
}

function ExamDateDialog({
  open,
  notebook,
  onClose,
  onSaved,
}: {
  open: boolean;
  notebook: Notebook;
  onClose: () => void;
  onSaved: () => void;
}) {
  const upcoming = notebook.examAt && daysUntil(notebook.examAt) >= 0 ? notebook.examAt : undefined;
  const [date, setDate] = useState(upcoming ? toDateInput(upcoming) : "");
  const [name, setName] = useState(upcoming ? (notebook.examName ?? "") : "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const today = toDateInput(Date.now());

  const save = async (clear = false) => {
    const at = clear ? null : fromDateInput(date);
    if (!clear && (at === null || at < startOfLocalDay(Date.now()))) {
      setError("Choose today or a day ahead.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await setNotebookExam(notebook.id, at, name);
      onSaved();
    } catch {
      setError("The date was not saved. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} title="Exam date">
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <p className="text-body leading-relaxed text-muted">
          Comtus plans a little each day up to it, and keeps every flashcard review before the exam.
        </p>
        <Field label="Date">
          <Input type="date" required min={today} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Name" hint="Optional">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Midterm, Board exam" maxLength={40} />
        </Field>
        {error && <ErrorNote>{error}</ErrorNote>}
        <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
          {notebook.examAt && (
            <Button variant="ghost" className="mr-auto" onClick={() => void save(true)} disabled={saving}>
              Remove date
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={saving} disabled={!date}>
            Save
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
