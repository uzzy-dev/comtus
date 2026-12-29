import "fake-indexeddb/auto";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../lib/db";
import { generateJSON } from "../lib/llm";
import { assess } from "../lib/readiness";
import { useSettings } from "../lib/settings";
import { QuizConfigForm } from "./generators/QuizFlow";
import type { Attempt } from "../lib/types";
import StudyDashboard from "./StudyDashboard";
import TeachBack from "./TeachBack";

vi.mock("../lib/llm", async (original) => ({ ...await original<typeof import("../lib/llm")>(), generateJSON: vi.fn() }));

function attempt(topic: string, scores: number[]): Attempt {
  return {
    id: topic, notebookId: "biology", generationId: "quiz", kind: "quiz", scope: "full",
    finishedAt: Date.now(), score: scores.reduce((a,b) => a + b, 0), total: scores.length,
    items: scores.map((credit, i) => ({ questionId: String(i), topic, credit, answered: true })),
  };
}

beforeEach(async () => {
  useSettings.setState({ provider: "openai-compatible", compatKey: "", compatBaseUrl: "https://openrouter.ai/api/v1" });
  await Promise.all([db.attempts.clear(), db.sources.clear(), db.generations.clear()]);
  vi.clearAllMocks();
});

describe("Study dashboard", () => {
  it("adapts difficulty to practice scores and distinguishes limited evidence", () => {
    expect(assess([attempt("Bone", [1])]).percent).toBeNull();
    expect(assess([attempt("Bone", [1,0])]).focus.difficulty).toBe("moderate");
    expect(assess([attempt("Bone", [1,1])]).focus.difficulty).toBe("hard");
  });

  it("uses the weakest topic to start an editable focused quiz", async () => {
    await db.attempts.bulkAdd([attempt("Skin", [1,1]), attempt("Heart", [0,0])]);
    render(<StudyDashboard notebooks={[{ id: "biology", name: "Biology", createdAt: 1, updatedAt: 1, sourceCount: 1 }]} onReview={vi.fn()} />);
    expect(await screen.findByText(/50% across 4 recent answers/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Practice Heart" }));
    await waitFor(() => expect(screen.getByDisplayValue("Heart")).toBeVisible());
    expect(screen.getByDisplayValue("easy")).toBeVisible();
    expect(screen.getByDisplayValue("5")).toBeVisible();
    expect(screen.getByRole("button", { name: "Write my quiz" })).toBeDisabled();
  });

  it("discards a cancelled quiz even if a keyless local model replies late", async () => {
    useSettings.setState({ compatBaseUrl: "http://localhost:11434/v1" });
    await db.sources.add({ id: "a", notebookId: "bio", title: "Cells", kind: "txt", content: "Cells divide.", chars: 13, tokens: 3, addedAt: 1 });
    let finish!: (value: unknown) => void;
    vi.mocked(generateJSON).mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const onDone = vi.fn();
    render(<QuizConfigForm notebookId="bio" onDone={onDone} onCancel={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Write my quiz" }));
    await waitFor(() => expect(generateJSON).toHaveBeenCalledOnce());
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(vi.mocked(generateJSON).mock.calls[0][0].signal?.aborted).toBe(true);
    finish({ questions: [{ stem: "Do cells divide?", format: "truefalse", options: ["True","False"], answerIndex: 0, answer: "True" }] });
    await screen.findByRole("button", { name: "Write my quiz" });
    expect(await db.generations.count()).toBe(0);
    expect(onDone).not.toHaveBeenCalled();
  });
});

describe("Teach Back", () => {
  it("keeps explanations local before setup", () => {
    render(<TeachBack notebookId="bio" onCancel={vi.fn()} />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "My private notes" } });
    expect(screen.getByRole("button", { name: "Check my explanation" })).toBeDisabled();
    expect(generateJSON).not.toHaveBeenCalled();
  });
  it("checks quoted feedback against selected sources and refuses invented passages", async () => {
    useSettings.setState({ compatBaseUrl: "http://localhost:11434/v1" });
    const source = { id: "a", notebookId: "bio", title: "Cells", kind: "txt" as const, content: "Cells divide.", chars: 13, tokens: 3, addedAt: 1 };
    await db.sources.bulkAdd([source, { ...source, id: "b", content: "Other material." }]);
    const feedback = { understood: "Correct.", improve: "Add detail.", followUp: "How?", quote: "Cells divide." };
    vi.mocked(generateJSON).mockResolvedValueOnce({ ...feedback, quote: "Other material." }).mockResolvedValueOnce(feedback);
    render(<TeachBack notebookId="bio" sourceIds={["a"]} onCancel={vi.fn()} />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Cells can divide" } });
    fireEvent.click(screen.getByRole("button", { name: "Check my explanation" }));
    expect(await screen.findByText(/quoted passage could not be verified/)).toBeVisible();
    expect(vi.mocked(generateJSON).mock.calls[0][0].user).not.toContain("Other material.");
    fireEvent.click(screen.getByRole("button", { name: "Check my explanation" }));
    expect(await screen.findByRole("button", { name: "Read in Cells" })).toBeVisible();
  });
});
