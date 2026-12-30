import { useEffect, useState } from "react";
import { costNano } from "../lib/credits";
import { trackEvent } from "../lib/analytics";
import { isTauri } from "../lib/desktop";
import type { StudyPlan } from "../lib/paypal";

const examples = {
  question: { input_tokens: 4000, output_tokens: 600 },
  quiz: { input_tokens: 12000, output_tokens: 3000 },
  exam: { input_tokens: 24000, output_tokens: 8000 },
};

export function estimateUses(budget: number, model: string) {
  const count = (kind: keyof typeof examples) => {
    const example = examples[kind];
    // The last call must still fit the proxy's full preflight reservation.
    const padded = Math.ceil(example.input_tokens * 110 / 100) + 1024;
    const reserve = costNano({ cache_creation: { ephemeral_1h_input_tokens: padded }, output_tokens: 16000 }, model);
    return budget < reserve ? 0 : 1 + Math.floor((budget - reserve) / costNano(example, model));
  };
  return { questions: count("question"), quizzes: count("quiz"), exams: count("exam") };
}

function Estimates({ budget }: { budget: number }) {
  const [model, setModel] = useState("claude-sonnet-5-6");
  const { questions, quizzes, exams } = estimateUses(budget, model);
  return (
    <div className="space-y-2 text-small">
      <label className="flex flex-wrap items-center gap-2 font-medium">
        Estimate for
        <select className="rounded-[var(--radius-field)] border border-hairline bg-surface px-2 py-1 text-ink"
          value={model} onChange={(e) => setModel(e.target.value)}>
          <option value="claude-sonnet-5-6">Sonnet 5.6</option>
          <option value="claude-opus-5-6">Opus 5.6</option>
          <option value="gpt-6.3-astra">GPT 6.3 Astra</option>
        </select>
      </label>
      <p aria-live="polite" className="tabular-nums">
        {questions ? `About ${questions} short answers, ${quizzes} quizzes or ${exams} mock exams.` :
          "This balance is below the amount reserved for an example answer on this model."}
      </p>
      <details className="text-muted">
        <summary className="cursor-pointer underline underline-offset-2">How we estimate use</summary>
        <p className="mt-2">Each example spends the allowance on one activity. We assume 4,000 input and 600 output tokens per answer, 12,000 and 3,000 per quiz, or 24,000 and 8,000 per exam. We allow for a temporary hold before each reply. Longer sources, reasoning and extra calls can reduce these estimates. Reusing cached text can increase them.</p>
      </details>
    </div>
  );
}

const VOTE = "comtus:monthly-preference-v1";
function MonthlyPreference() {
  const [voted, setVoted] = useState(() => {
    try { return !!localStorage.getItem(VOTE); } catch { return false; }
  });
  if (isTauri() || import.meta.env.VITE_MONTHLY_SURVEY !== "1") return null;
  if (voted) return <p role="status" className="text-small text-muted">Thanks for weighing in. No subscription was started.</p>;
  function vote(choice: "monthly" | "once") {
    trackEvent("billing_preference", { choice });
    try { localStorage.setItem(VOTE, choice); } catch { /* Keep the vote in this view. */ }
    setVoted(true);
  }
  return (
    <fieldset className="space-y-2 text-small">
      <legend className="font-medium">Would you prefer a monthly study allowance?</legend>
      <p className="text-muted">Optional anonymous poll. This won’t change your purchase or start a subscription.</p>
      <div className="flex flex-wrap gap-3">
        <button type="button" className="underline underline-offset-2" onClick={() => vote("monthly")}>I’d prefer monthly</button>
        <button type="button" className="underline underline-offset-2" onClick={() => vote("once")}>Keep one-time passes</button>
      </div>
    </fieldset>
  );
}

export function PassPreview({ plan }: { plan: StudyPlan }) {
  return (
    <div className="my-4 space-y-3">
      <Estimates budget={plan.budgetNano} />
      <p className="text-small text-muted">First and repeat purchases include the same allowance.</p>
      <MonthlyPreference />
    </div>
  );
}

type Balance = { kind: "credits" | "requests"; remaining: number; total: number };

export function PassBalance({ token }: { token: string }) {
  const [balance, setBalance] = useState<Balance>();
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const origin = (import.meta.env.VITE_API_ORIGIN || window.location.origin).replace(/\/+$/, "");
    setBalance(undefined);
    setError("");
    void fetch(origin + "/api/anthropic/balance", {
      method: "POST", headers: { "x-api-key": token }, cache: "no-store", redirect: "error", signal: controller.signal,
    }).then(async (res) => {
      if (res.status === 401) {
        if (!controller.signal.aborted) setError("This pass is invalid, expired or revoked.");
        return;
      }
      if (!res.ok) throw new Error();
      const data: Balance = await res.json();
      if (!["credits", "requests"].includes(data.kind) || !Number.isSafeInteger(data.remaining)
        || !Number.isSafeInteger(data.total) || data.total <= 0 || data.remaining < 0 || data.remaining > data.total) throw new Error();
      if (!controller.signal.aborted) setBalance(data);
    }).catch(() => {
      if (!controller.signal.aborted) setError("Balance unavailable. Try again shortly.");
    });
    return () => controller.abort();
  }, [token, revision]);
  return (
    <div className="space-y-2 text-small">
      <p role="status">{error || (!balance ? "Checking balance…" :
        balance.kind === "requests" ? `${balance.remaining} requests left` :
        `${Math.ceil(100 * balance.remaining / balance.total)}% of your allowance left`)}</p>
      {balance && balance.remaining <= balance.total / 10 && <p className="text-rust">Low balance. Save your pass code before switching passes.</p>}
      {balance?.kind === "credits" && balance.remaining > 0 && <Estimates budget={balance.remaining} />}
      {(error || balance) && <button type="button" className="underline" onClick={() => setRevision((v) => v + 1)}>Refresh balance</button>}
    </div>
  );
}
