import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowsClockwise } from "@phosphor-icons/react";
import "./study-field-guide.css";
import { ICON } from "../ui/iconScale";

/** The mock exams the desk ships with. LandingPage.test.tsx holds these to
 *  EXAM_PRESETS; importing that module here would pull the whole exam flow into
 *  the landing bundle. */
export const MOCK_EXAMS = [
  { id: "pnle", name: "PNLE", exam: "Philippine Nurse Licensure Exam", items: 100, minutes: 120 },
  { id: "let", name: "LET", exam: "Licensure Exam for Teachers", items: 150, minutes: 150 },
  { id: "cpa", name: "CPA Board", exam: "Certified Public Accountant Licensure Exam", items: 100, minutes: 120 },
  { id: "ce", name: "CE Board", exam: "Civil Engineers Licensure Exam", items: 100, minutes: 120 },
] as const;

export default function StudyFieldGuide() {
  const [answerOpen, setAnswerOpen] = useState(false);

  return (
    <section id="study-tools" className="field-guide" aria-labelledby="landing-tools-title">
      <div className="landing-container">
        <div className="field-guide-body">
          <div className="field-guide-copy">
            <h2 id="landing-tools-title">There’s more than one way into a chapter.</h2>
            <dl className="field-guide-formats">
              <div><dt>Flashcards and quizzes</dt><dd>Recall an idea before you turn the card. Read the explanation when you miss one.</dd></div>
              <div><dt>Study guides and timelines</dt><dd>Give a long chapter a shape, then follow the details back to your sources.</dd></div>
              <div><dt>Essay feedback and Teach Back</dt><dd>Explain it in your own words and see where the explanation breaks.</dd></div>
            </dl>
          </div>
          <figure className="field-guide-figure">
            <article className="field-guide-card" data-turned={answerOpen} aria-label="Sample recall card">
              <div className="field-guide-card-turn">
                <div className="field-guide-card-face field-guide-card-question" aria-hidden={answerOpen}>
                  <h3>Close the page. What stayed?</h3>
                  <p>How is recognising an idea different from recalling it?</p>
                </div>
                <div className="field-guide-card-face field-guide-card-answer" aria-hidden={!answerOpen}>
                  <h3>Familiar isn’t remembered.</h3>
                  <p>Recognition uses a clue in front of you. Recall brings the idea to mind without that clue.</p>
                </div>
              </div>
              <button type="button" className="btn btn-secondary btn-md" aria-pressed={answerOpen} onClick={() => setAnswerOpen((current) => !current)}>
                <ArrowsClockwise size={ICON.lg} aria-hidden="true" />Turn the card
              </button>
            </article>
            <figcaption>A sample flashcard. Give it a turn.</figcaption>
          </figure>
        </div>

        <div className="field-guide-exams">
          <div className="field-guide-exams-heading">
            <h3>Sit the whole exam before exam day.</h3>
            <p>Timed mock exams, sectioned like the board and written from your review material. Or set the items and minutes yourself.</p>
          </div>
          <table>
            <thead><tr><th scope="col">Mock exam</th><th scope="col">Items</th><th scope="col">Minutes</th></tr></thead>
            <tbody>
              {MOCK_EXAMS.map((mock) => (
                <tr key={mock.id} data-landing-reveal>
                  <th scope="row"><strong>{mock.name}</strong><span>{mock.exam}</span></th>
                  <td>{mock.items}</td>
                  <td>{mock.minutes}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Link to="/studio" className="landing-text-link">Find your way at the desk</Link>
        </div>
      </div>
    </section>
  );
}
