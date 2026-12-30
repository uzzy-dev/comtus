import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Check, X } from "@phosphor-icons/react";
import { Button } from "../ui";
import { ICON } from "../ui/iconScale";

/** Four items, one from each board the desk has a mock exam for. The source line
 *  is split so the sentence that settles the answer can be marked. */
export const SAMPLE_EXAM = [
  {
    exam: "Nursing",
    topic: "Beta blockers",
    stem: "Before giving metoprolol, the nurse counts an apical pulse of 52. What should the nurse do first?",
    choices: ["Give the dose with food", "Hold the dose and tell the prescriber", "Give half the dose", "Check again in four hours"],
    answer: 1,
    why: "Metoprolol slows the heart, and this pulse is already too slow.",
    before: "Count the apical pulse for one full minute.",
    passage: "If it is below 60, hold the dose and notify the prescriber.",
  },
  {
    exam: "Accountancy",
    topic: "Straight-line depreciation",
    stem: "Equipment costs ₱500,000, will be worth ₱50,000 at the end, and lasts five years. What is the yearly straight-line depreciation?",
    choices: ["₱45,000", "₱100,000", "₱90,000", "₱110,000"],
    answer: 2,
    why: "₱450,000 over five years is ₱90,000. Choosing ₱100,000 means the residual value was left in.",
    before: "Spread the depreciable amount evenly.",
    passage: "Subtract the residual value from the cost, then divide by the useful life.",
  },
  {
    exam: "Teaching",
    topic: "Kinds of assessment",
    stem: "A teacher reads exit tickets to decide what to reteach tomorrow. What kind of assessment is this?",
    choices: ["Summative", "Diagnostic", "Norm-referenced", "Formative"],
    answer: 3,
    why: "The results change tomorrow’s lesson. No final grade is given.",
    before: "Assessment is named by how the results are used.",
    passage: "Formative assessment gathers evidence during learning so that teaching can change.",
  },
  {
    exam: "Civil engineering",
    topic: "Pressure in still water",
    stem: "What is the gauge pressure 10 m below the surface of fresh water?",
    choices: ["98.1 kPa", "9.81 kPa", "199.4 kPa", "1,000 kPa"],
    answer: 0,
    why: "9.81 × 10 = 98.1 kPa. Adding air pressure gives 199.4 kPa, which is absolute pressure.",
    before: "The unit weight of fresh water is 9.81 kN/m³.",
    passage: "Pressure in a still liquid grows with depth: p = γh.",
  },
] as const;

const LETTERS = ["A", "B", "C", "D"] as const;

/** A sample mock exam the visitor can sit in the hero. Shading a bubble marks the
 *  item at once and shows the line of the source that settles it, which is what
 *  the desk does with a student's own chapters. */
export default function AnswerSheet() {
  const [answers, setAnswers] = useState<number[]>([]);
  const [index, setIndex] = useState(0);
  const stemRef = useRef<HTMLHeadingElement>(null);

  const total = SAMPLE_EXAM.length;
  const done = index === total;
  const item = SAMPLE_EXAM[Math.min(index, total - 1)];
  const chosen = done ? undefined : answers[index];
  const missed = SAMPLE_EXAM.filter((question, i) => answers[i] !== question.answer);

  const turnTo = (next: number) => {
    setIndex(next);
    // The button that was pressed is gone on the next page, so focus follows the page.
    requestAnimationFrame(() => stemRef.current?.focus({ preventScroll: true }));
  };

  return (
    <div className="theme-daylight answer-sheet" role="region" aria-label="Sample exam">
      <div className="answer-sheet-strip" aria-hidden="true">
        {SAMPLE_EXAM.map((question, row) => (
          <div key={question.topic} className="answer-sheet-row" data-current={row === index}>
            <span>{row + 1}</span>
            {LETTERS.map((letter, column) => (
              <i
                key={letter}
                data-shaded={answers[row] === column}
                data-key={answers[row] !== undefined && question.answer === column}
              />
            ))}
          </div>
        ))}
      </div>

      {done ? (
        <div className="answer-sheet-body answer-sheet-score">
          <h2 ref={stemRef} tabIndex={-1}><strong>{total - missed.length}</strong> of {total}</h2>
          {missed.length === 0 ? (
            <p>All four. Your own chapters will ask harder questions than these.</p>
          ) : (
            <>
              <p>Study these again before anything else:</p>
              <ul>{missed.map((question) => <li key={question.topic}><mark>{question.topic}</mark><span>{question.exam}</span></li>)}</ul>
            </>
          )}
          <div className="answer-sheet-foot">
            <Link to="/studio" className="btn btn-primary btn-md">Make one from your chapter</Link>
            <Button variant="ghost" onClick={() => { setAnswers([]); turnTo(0); }}>Start over</Button>
          </div>
        </div>
      ) : (
        <div className="answer-sheet-body" key={index}>
          <p className="answer-sheet-exam">{item.exam}<span>Item {index + 1} of {total}</span></p>
          <h2 ref={stemRef} tabIndex={-1} id="answer-sheet-stem">{item.stem}</h2>
          <div className="answer-sheet-choices" role="group" aria-labelledby="answer-sheet-stem">
            {item.choices.map((choice, choiceIndex) => {
              const isKey = choiceIndex === item.answer;
              const state = chosen === undefined ? undefined : isKey ? "right" : chosen === choiceIndex ? "wrong" : "rest";
              return (
                <button
                  key={choice}
                  type="button"
                  aria-pressed={chosen === choiceIndex}
                  // Not `disabled`: that would drop keyboard focus the moment an answer is given.
                  aria-disabled={chosen !== undefined}
                  data-state={state}
                  onClick={() => { if (chosen === undefined) setAnswers([...answers, choiceIndex]); }}
                >
                  <span className="answer-bubble" aria-hidden="true">
                    {state === "right" ? <Check size={ICON.md} weight="bold" /> : state === "wrong" ? <X size={ICON.md} weight="bold" /> : LETTERS[choiceIndex]}
                  </span>
                  <span>{choice}</span>
                </button>
              );
            })}
          </div>
          {chosen === undefined && (
            <div className="answer-sheet-covered">The line from the chapter shows here once you answer.<i aria-hidden="true" /><i aria-hidden="true" /></div>
          )}
          <div className="answer-sheet-result" role="status">
            {chosen !== undefined && (
              <>
                <p><strong>{chosen === item.answer ? "Correct." : `Not quite. The answer is ${LETTERS[item.answer]}.`}</strong> {item.why}</p>
                <p className="answer-sheet-source">{item.before} <mark>{item.passage}</mark></p>
              </>
            )}
          </div>
          <div className="answer-sheet-foot">
            {chosen === undefined ? (
              <p>Shade an answer. It is marked right away.</p>
            ) : (
              <button type="button" className="btn btn-primary btn-md" onClick={() => turnTo(index + 1)}>
                {index + 1 === total ? "See your score" : "Next item"}<ArrowRight size={ICON.lg} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
