import { useEffect, useState } from "react";
import { db } from "../lib/db";
import { assess, type Focus } from "../lib/readiness";
import { examCountdown } from "../lib/exam";
import type { Attempt, Notebook } from "../lib/types";
import { Button } from "../ui";
import { QuizConfigForm } from "./generators/QuizFlow";
import { Modal } from "./ui";
import { loadFocus } from "./focus";
import "./review-due.css";

type Snapshot = ReturnType<typeof assess>;

function Evidence({ data }: { data: Snapshot }) {
  return (
    <p className="text-small text-muted leading-relaxed">
      {data.percent === null ? "Answer twice on a topic to see its progress." :
        <>{data.percent}% across {data.total} recent answers. {data.topics.length > 1 && <>{data.steady.length} of {data.topics.length} topics at 80% or higher.</>}</>}
      {data.mocks.length > 0 && <> Latest mock exam {data.mocks[0]}%{data.mocks.length > 1 && <>, previously {data.mocks[1]}%</>}.</>}
    </p>
  );
}

/** The score as a row of an answer sheet. The sentence beside it says the same in words. */
export function ScoreBubbles({ percent }: { percent: number }) {
  return (
    <span className="score-bubbles" aria-hidden="true">
      {Array.from({ length: 10 }, (_, i) => <i key={i} data-shaded={i < Math.round(percent / 10)} />)}
    </span>
  );
}

function action(focus: Focus) {
  return focus.scope ? `Practice ${focus.scope}` : "Try a short quiz";
}

export function Readiness({ notebookId, version, onStart }: {
  notebookId: string;
  version: number;
  onStart: (focus: Focus) => void;
}) {
  const [data, setData] = useState<Snapshot | null>(null);
  useEffect(() => {
    let active = true;
    async function load() {
      const attempts = await db.attempts.where("notebookId").equals(notebookId).toArray();
      if (active) setData(attempts.length ? assess(attempts) : null);
    }
    void load().catch(() => { if (active) setData(null); });
    return () => { active = false; };
  }, [notebookId, version]);
  if (!data) return null;
  return (
    <section className="study-standing" aria-label="Exam readiness">
      <h3>Exam readiness</h3>
      <Evidence data={data} />
      <details className="text-small text-muted">
        <summary className="cursor-pointer">How this is measured</summary>
        <p>Based on the last 2 to 12 answers per topic, including retries. This is a practice score. Exam results may differ. Untested material is excluded.</p>
        {data.steady.length > 0 && <p>At or above 80%: {data.steady.map((t) => t.topic).join(", ")}.</p>}
      </details>
      <Button size="sm" variant="secondary" className="mt-2 max-w-full" onClick={() => onStart(data.focus)}>
        <span className="truncate">{data.focus.count} {data.focus.difficulty} questions{data.focus.scope && ` on ${data.focus.scope}`}</span>
      </Button>
    </section>
  );
}

type Row = { notebook: Notebook & { sourceCount: number }; data: Snapshot; countdown: string | null };

export default function StudyDashboard({ notebooks, onReview }: {
  notebooks: Row["notebook"][];
  onReview: (notebookId: string, generationId: string) => void;
}) {
  const [rows, setRows] = useState<Row[]>([]);
  const [active, setActive] = useState<Row | null>(null);
  useEffect(() => {
    let current = true;
    async function load() {
      const history = new Map<string, Attempt[]>();
      for (const attempt of await db.attempts.toArray()) {
        const list = history.get(attempt.notebookId) ?? [];
        list.push(attempt);
        history.set(attempt.notebookId, list);
      }
      if (!current) return;
      const next = notebooks.flatMap((notebook) => {
        const countdown = examCountdown(notebook);
        if (!countdown && !history.has(notebook.id)) return [];
        return [{ notebook, countdown, data: assess(history.get(notebook.id) ?? []) }];
      });
      const priority = (r: Row) => r.countdown ? r.notebook.examAt! : Number.MAX_SAFE_INTEGER;
      setRows(next.sort((a, b) => priority(a) - priority(b) || (a.data.percent ?? 0) - (b.data.percent ?? 0)));
    }
    const refresh = () => { void load().catch(() => { if (current) setRows([]); }); };
    refresh();
    window.addEventListener("focus", refresh);
    return () => { current = false; window.removeEventListener("focus", refresh); };
  }, [notebooks]);

  if (!rows.length) return null;
  return (
    <section className="study-plan" aria-label="Today's study plan">
      <h2>Today’s study plan</h2>
      <ul>
        {rows.slice(0, 3).map(({ notebook, data, countdown }) => (
          <li key={notebook.id}>
            <div className="study-plan-copy">
              <h3>{notebook.name}</h3>
              {countdown && <p className="study-plan-exam">{countdown}</p>}
              {data.percent !== null && <ScoreBubbles percent={data.percent} />}
              <Evidence data={data} />
            </div>
            {notebook.sourceCount > 0 && (
              <Button size="sm" className="max-w-full" variant="secondary"
                onClick={() => setActive({ notebook, data, countdown })}>
                <span className="truncate">{action(data.focus)}</span>
              </Button>
            )}
          </li>
        ))}
      </ul>
      {active && (
        <Modal open onClose={() => setActive(null)} title={active.notebook.name} wide>
          <QuizConfigForm notebookId={active.notebook.id} focus={active.data.focus} sourceIds={loadFocus(active.notebook.id) ?? undefined}
            onCancel={() => setActive(null)}
            onDone={(g) => { setActive(null); onReview(g.notebookId, g.id); }} />
        </Modal>
      )}
    </section>
  );
}
