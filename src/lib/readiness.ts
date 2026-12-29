import { topicStanding } from "./attempts";
import type { Attempt, QuizConfig } from "./types";

export type Focus = Pick<QuizConfig, "scope" | "count" | "difficulty">;

export function assess(attempts: Attempt[]) {
  const topics = topicStanding(attempts);
  const total = topics.reduce((sum, t) => sum + t.total, 0);
  const earned = topics.reduce((sum, t) => sum + t.earned, 0);
  const steady = topics.filter((t) => t.earned / t.total >= 0.8);
  const weakest = topics[0];
  const ratio = weakest ? weakest.earned / weakest.total : 0;
  const focus: Focus = {
    scope: weakest?.topic ?? "",
    count: ratio < 0.5 ? 5 : 10,
    difficulty: !weakest ? "mixed" : ratio < 0.5 ? "easy" : ratio < 0.8 ? "moderate" : "hard",
  };
  const mocks = attempts.filter((a) => a.kind === "exam" && a.scope === "full" && a.total > 0)
    .sort((a, b) => b.finishedAt - a.finishedAt).slice(0, 2)
    .map((a) => Math.round(100 * a.score / a.total));
  return { total, topics, percent: total ? Math.round(100 * earned / total) : null, steady, focus, mocks };
}
