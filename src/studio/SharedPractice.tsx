import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { AssessmentContent, AssessmentGraph } from "../components/AssessmentContent";
import { groupScores, sealScore, submitScore } from "../lib/cloudSlot";
import { loadPractice, type Practice } from "../lib/sharedPractice";
import { Button } from "../ui";
import "./generators/study-feedback.css";

export default function SharedPractice() {
  const { hash } = useLocation();
  return <main className="h-[100dvh] overflow-y-auto bg-ground px-5 py-8 text-body text-ink sm:py-16">
    <div className="mx-auto max-w-2xl space-y-6 [overflow-wrap:anywhere]">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-4">
        <Link to="/" className="font-display text-heading">Comtus</Link>
        <Link to="/studio" className="text-small underline">Open my desk</Link>
      </header>
      <Group key={hash} hash={hash} />
    </div>
  </main>;
}

function Group({ hash }: { hash: string }) {
  const [data, setData] = useState<{ practice: Practice; code: string }>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    void loadPractice(hash).then((result) => {
      if (active) setData(result);
    }).catch((err) => {
      if (active) setError(err instanceof Error ? err.message : "Unable to load this study set.");
    });
    return () => { active = false; };
  }, [hash]);

  if (error) return <><p role="alert">{error}</p><Button onClick={() => window.location.reload()}>Retry</Button></>;
  if (!data) return <p role="status">Opening shared practice…</p>;
  return <>
    <h1 className="font-display text-heading">{data.practice.title}</h1>
    <Session key={attempt} {...data} retry={() => setAttempt(attempt + 1)} />
  </>;
}

function Session({ practice, code, retry }: { practice: Practice; code: string; retry: () => void }) {
  const [index, setIndex] = useState(0);
  const [correct, setCorrect] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [shared, setShared] = useState(false);
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState("");
  const [error, setError] = useState("");
  const sealed = useRef("");
  const item = practice.items[index];
  const total = practice.items.length;

  function next(earned: boolean) {
    if (earned) setCorrect(correct + 1);
    setPicked(null);
    setRevealed(false);
    setIndex(index + 1);
  }

  async function compare(post: boolean) {
    setError("");
    setBusy(true);
    try {
      if (post) {
        sealed.current ||= await sealScore(code, correct);
        await submitScore(code, sealed.current);
        setShared(true);
      }
      const scores = await groupScores(code, total);
      const average = scores.reduce((sum, n) => sum + n, 0) / scores.length;
      setSummary(scores.length
        ? `Group average: ${average.toFixed(1)} out of ${total} across ${scores.length} shared attempt${scores.length === 1 ? "" : "s"}.`
        : "No scores shared yet.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reach the group.");
    } finally {
      setBusy(false);
    }
  }

  return <>
    {item ? (
      <section className="space-y-5" aria-live="polite">
        <p className="text-small tabular-nums text-muted">Item {index + 1} of {total}</p>
        <AssessmentContent>{item.front}</AssessmentContent>
        {item.graph && <AssessmentGraph graph={item.graph} />}
        {item.options ? (
          <div className="space-y-2">
            {item.options.map((option, i) => (
              <button key={i} type="button" disabled={revealed} data-state={!revealed ? "idle" : i === item.correct ? "answer" : i === picked ? "wrong" : "idle"}
                className="quiz-option flex w-full items-center gap-3.5 rounded-[var(--radius-control)] border border-hairline px-4 py-3 text-left"
                onClick={() => { setPicked(i); setRevealed(true); }}>
                <span className="quiz-bubble">{String.fromCharCode(65 + i)}</span>
                <AssessmentContent inline>{option}</AssessmentContent>
                {i === picked && <span className="ml-auto text-small">Your choice</span>}
              </button>
            ))}
          </div>
        ) : !revealed && <Button onClick={() => setRevealed(true)}>Reveal answer</Button>}
        {revealed && <>
          <p className="font-medium">{item.options ? picked === item.correct ? "Correct" : "Review the answer" : "How did you do?"}</p>
          <AssessmentContent>{item.back}</AssessmentContent>
          {item.options ?
            <Button onClick={() => next(picked === item.correct)}>{index + 1 === total ? "Finish" : "Next"}</Button> :
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => next(false)}>Needs practice</Button>
              <Button onClick={() => next(true)}>Got it</Button>
            </div>}
        </>}
      </section>
    ) : (
      <section className="space-y-4" aria-live="polite">
        <h2 className="font-display text-heading">You got {correct} out of {total}</h2>
        <p className="text-muted">Share only your score with the group. Your name and answers stay private.</p>
        <div className="flex flex-wrap gap-3">
          <Button disabled={shared || busy} onClick={() => void compare(true)}>{shared ? "Score shared" : "Share my score"}</Button>
          <Button variant="secondary" disabled={busy} onClick={retry}>Practice again</Button>
        </div>
      </section>
    )}
    <footer className="space-y-2 border-t border-hairline pt-4 text-small text-muted">
      <Button size="sm" variant="ghost" loading={busy} onClick={() => void compare(false)}>Check group average</Button>
      {summary && <p role="status">{summary}</p>}
      {error && <p role="alert" className="text-rust">{error}</p>}
      <p>The last 100 voluntary scores count, including repeat attempts and self-marked answers.</p>
    </footer>
  </>;
}
