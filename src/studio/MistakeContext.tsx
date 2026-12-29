import { useState } from "react";
import type { Flashcard, QuizPayload, QuizQuestion, Source } from "../lib/types";
import { db } from "../lib/db";
import { AssessmentContent } from "../components/AssessmentContent";
import SourceReader from "./SourceReader";
import { Button } from "../ui";

export default function MistakeContext({ card, notebookId }: { card: Flashcard; notebookId: string }) {
  const [question, setQuestion] = useState<{ title: string; item: QuizQuestion } | null>(null);
  const [source, setSource] = useState<Source | null>(null);
  const [notice, setNotice] = useState("");

  async function revisit() {
    setNotice("");
    try {
      const gen = card.generationId && await db.generations.get(card.generationId);
      if (gen && gen.notebookId === notebookId && (gen.kind === "quiz" || gen.kind === "exam")) {
        const item = (gen.payload as QuizPayload).questions.find((q) => q.id === card.questionId);
        if (item) return setQuestion({ title: gen.title, item });
      }
      setNotice("The original question is no longer available.");
    } catch {
      setNotice("Could not open the question. Try again.");
    }
  }

  async function read() {
    setNotice("");
    try {
      const matches = await db.sources.where("notebookId").equals(notebookId)
        .filter((row) => row.title.trim() === card.sourceHint?.trim()).limit(2).toArray();
      if (matches.length === 1) setSource(matches[0]);
      else setNotice("Could not identify a unique source with this title.");
    } catch {
      setNotice("Could not open the source. Try again.");
    }
  }

  return (
    <div className="space-y-2 text-small">
      <div className="flex flex-wrap gap-2">
        <Button variant="ghost" size="sm" onClick={() => question ? setQuestion(null) : void revisit()}>
          {question ? "Hide original question" : "View original question"}
        </Button>
        {typeof card.sourceHint === "string" && card.sourceHint.trim() && (
          <Button variant="ghost" size="sm" className="max-w-full" onClick={() => void read()}>
            <span className="truncate">Suggested source: {card.sourceHint}</span>
          </Button>
        )}
      </div>
      {notice && <p role="status">{notice}</p>}
      {question && (
        <div className="space-y-2">
          <strong>{question.title}</strong>
          <AssessmentContent>{question.item.stem}</AssessmentContent>
          {question.item.options.length > 0 && <ol className="ml-5 list-[upper-alpha]">{question.item.options.map((o,i) => (
            <li key={i}><AssessmentContent>{o}</AssessmentContent></li>
          ))}</ol>}
          <AssessmentContent>{question.item.rationale}</AssessmentContent>
        </div>
      )}
      {source && <SourceReader source={source} onClose={() => setSource(null)} />}
    </div>
  );
}
