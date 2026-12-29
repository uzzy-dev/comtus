import { validateQuestionGraph } from "./assessmentContent";
import { reviewCards } from "./cloze";
import { cloudOrigin, newCode, parseCode, readSlot, writeSlot } from "./cloudSlot";
import { TransferError } from "./transfer";
import type { FlashcardsPayload, Generation, QuestionGraph, QuizPayload } from "./types";

interface Prompt {
  front: string;
  back: string;
  graph?: QuestionGraph;
  options?: string[];
  correct?: number;
}
export interface Practice {
  title: string;
  items: Prompt[];
}

function invalid(): never {
  throw new TransferError("This study set is invalid or too large. Try a set of up to 500 items.");
}

const content = (value: unknown, max = 12000) =>
  typeof value === "string" && value.trim() && value.length <= max ? value : invalid();

export function parsePractice(input: unknown): Practice {
  if (!input || typeof input !== "object") invalid();
  const { title, items } = input as Practice;
  if (!Array.isArray(items) || !items.length || items.length > 500) invalid();
  return {
    title: content(title, 240),
    items: items.map((item) => {
      if (!item || typeof item !== "object") invalid();
      const result: Prompt = { front: content(item.front), back: content(item.back) };
      if (item.graph !== undefined) result.graph = validateQuestionGraph(item.graph) ?? invalid();
      if (item.options !== undefined || item.correct !== undefined) {
        if (!Array.isArray(item.options) || item.options.length < 2 || item.options.length > 12 ||
          typeof item.correct !== "number" || !Number.isInteger(item.correct) ||
          item.correct < 0 || item.correct >= item.options.length) invalid();
        result.options = item.options.map((o) => content(o, 4000));
        result.correct = item.correct;
      }
      return result;
    }),
  };
}

// Only projected prompts go on the wire. Never include notebook ids, source
// references, the generation config, previous attempts or progress.
export function makePractice(gen: Generation): Practice {
  if (gen.kind === "flashcards") {
    return parsePractice({ title: gen.title, items: reviewCards((gen.payload as FlashcardsPayload).cards) });
  }
  if (gen.kind !== "quiz" && gen.kind !== "exam") invalid();
  const items = (gen.payload as QuizPayload).questions.map((question) => {
    const choice = question.format === "mcq" || question.format === "truefalse";
    const answer = choice ? question.options[question.answerIndex] : question.answer;
    return {
      front: question.stem,
      back: [answer, question.rationale].filter(Boolean).join("\n\n"),
      graph: question.graph,
      ...(choice ? { options: question.options, correct: question.answerIndex } : {}),
    };
  });
  return parsePractice({ title: gen.title, items });
}

export async function publishPractice(gen: Generation) {
  const code = newCode();
  const practice = makePractice(gen);
  await writeSlot("practice", code, JSON.stringify(practice));
  return `${cloudOrigin()}/practice#study=${code}`;
}

export async function loadPractice(hash: string) {
  if (!hash.startsWith("#study=")) invalid();
  const code = parseCode(hash.slice(7));
  const { plain } = await readSlot("practice", code);
  return { code, practice: parsePractice(JSON.parse(plain)) };
}
