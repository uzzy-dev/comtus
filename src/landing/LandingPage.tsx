import { useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { CaretDown, HardDrives, PlugsConnected } from "@phosphor-icons/react";
import { Button } from "../ui";
import { startOpenRouterOAuth } from "../lib/openrouterAuth";
import { FIRST_TOPUP_OFFER, STUDY_PLANS } from "../lib/paypal";
import { trialEnabled } from "../lib/trial";
import { useMotionMode } from "../studio/fx";
import Nav from "./Nav";
import Footer from "./Footer";
import AnswerSheet from "./AnswerSheet";
import OnboardingModal from "./OnboardingModal";
import StudyFieldGuide from "./StudyFieldGuide";
import DesktopSection from "./DesktopSection";
import { usePublicPageEntry } from "./usePublicPageEntry";
import { useSmoothScroll } from "./useSmoothScroll";
import "./landing.css";
import "./landing-motion.css";
import { ICON } from "../ui/iconScale";

/** One answer, claim by claim, beside the page it came from. */
const EVIDENCE = [
  {
    claim: "Rereading makes a page feel familiar, which is easy to mistake for knowing it.",
    before: "Reading is where learning starts.",
    passage: "Each reread makes the words more familiar, and familiarity can pass for understanding.",
  },
  {
    claim: "Pulling the idea from memory shows you what you can really recall.",
    before: "Retrieval practice means bringing an idea to mind without looking at the page.",
    passage: "It shows what you remember, and what you only recognise.",
  },
  {
    claim: "Check your notes straight after, then spend the next session on what you missed.",
    before: "Read a short section, put it away and explain it in your own words.",
    passage: "Then open your notes, check the explanation and return to the parts you missed.",
  },
] as const;

/** Remembered out of ten, by topic. A sample, and labelled as one on the page. */
const TOPICS = [
  { name: "Dosage calculation", right: 3 },
  { name: "Endocrine drugs", right: 5 },
  { name: "Cardiac drugs", right: 7 },
  { name: "Antibiotics", right: 8 },
  { name: "Autonomic drugs", right: 9 },
] as const;

/** The highlighter under the one phrase the headline leans on. Decorative: the
 *  words carry the meaning, so it stays out of the accessibility tree. */
function MarkerStroke() {
  return (
    <svg className="landing-marker-stroke" viewBox="0 0 300 60" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <path d="M4 9 C 70 3, 190 5, 297 2 L 294 21 L 299 38 L 293 56 C 190 53, 96 60, 6 57 L 9 38 L 2 24 Z" />
    </svg>
  );
}

/** The lamp over the sample paper: a banker's shade, its rim and pull chain. */
function DeskLamp() {
  return (
    <svg className="landing-lamp" viewBox="0 0 560 150" aria-hidden="true" focusable="false">
      <path className="landing-lamp-metal" d="M273 0h14v36h-14z" />
      <path className="landing-lamp-glass" d="M52 118 C52 64 108 34 190 34 H370 C452 34 508 64 508 118 Z" />
      <path className="landing-lamp-shine" d="M84 98 C92 68 134 50 196 50 H300" />
      <path className="landing-lamp-metal" d="M46 116h468a5 5 0 0 1 0 10H46a5 5 0 0 1 0-10z" />
      <path className="landing-lamp-chain" d="M404 126v18" />
      <circle className="landing-lamp-metal" cx="404" cy="146" r="4" />
    </svg>
  );
}

function EvidenceDemo() {
  const [active, setActive] = useState(0);

  const show = (index: number) => {
    setActive(index);
    // Only scrolls when the passage is out of view, as it is on a phone.
    document.getElementById(`sample-passage-${index}`)?.scrollIntoView?.({ block: "nearest" });
  };

  return (
    <div className="landing-evidence" role="group" aria-label="Sample answer and its source">
      <div className="landing-evidence-answer">
        <p className="landing-evidence-question">Why test myself instead of reading it again?</p>
        <ul>
          {EVIDENCE.map(({ claim }, index) => (
            <li key={claim}>
              {claim}{" "}
              <button type="button" aria-pressed={active === index} aria-label={`Show source ${index + 1}, Study notes page 12`} onClick={() => show(index)}>{index + 1}</button>
            </li>
          ))}
        </ul>
        <p className="landing-evidence-hint">Press a number to see the line behind it.</p>
      </div>
      <article id="sample-source" className="landing-evidence-page">
        <header><span>Study notes</span><span>page 12</span></header>
        <h3>Learning by remembering</h3>
        {EVIDENCE.map(({ before, passage }, index) => (
          <p key={passage} id={`sample-passage-${index}`}>
            {before} {active === index ? <mark>{passage}</mark> : passage}
          </p>
        ))}
      </article>
    </div>
  );
}

export default function LandingPage() {
  const titleRef = usePublicPageEntry();
  const motionMode = useMotionMode();
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [connectionError, setConnectionError] = useState("");
  useSmoothScroll(motionMode === "full");

  const connectOpenRouter = async () => {
    setConnecting(true);
    setConnectionError("");
    try {
      await startOpenRouterOAuth();
    } catch {
      setConnectionError("The connection could not be opened. Try again, or add your key at the desk under AI Models.");
    } finally {
      setConnecting(false);
    }
  };

  return (
    <div className="landing-site landing-home" data-motion={motionMode}>
      <a className="landing-skip-link" href="#landing-main">Skip to content</a>
      <Nav onLanding />
      <main id="landing-main" tabIndex={-1}>
        <section className="theme-desk landing-hero" id="hero" aria-labelledby="landing-title">
          <div className="landing-container landing-hero-inner">
            <div className="landing-hero-copy">
              <h1 ref={titleRef} id="landing-title" tabIndex={-1}>
                <span className="landing-line"><span className="landing-line-text">From reading it</span></span>{" "}
                <span className="landing-line"><span className="landing-line-text">to <span className="landing-marker"><MarkerStroke /><span>knowing it.</span></span></span></span>
              </h1>
              <p className="landing-hero-lead">Comtus turns your chapters into answers you can trace and practice exams that show what to study next.</p>
              <div className="landing-hero-actions">
                <Link to="/studio" className="btn btn-primary landing-open-desk">Open the desk</Link>
                <button className="landing-text-button" type="button" onClick={() => setOnboardingOpen(true)}>Set up with a guide</button>
              </div>
              <p className="landing-hero-note">{trialEnabled() ? "Add your notes for up to three trial questions with Claude. No provider setup. Network limits apply." : "No account needed. Your notebooks stay on this device."}</p>
            </div>
            <div className="landing-hero-desk">
              <DeskLamp />
              <AnswerSheet />
              <p className="landing-hero-caption">Sample questions. Yours are written from your own chapters.</p>
            </div>
          </div>
        </section>

        <section id="how-it-works" className="landing-section landing-container" aria-labelledby="landing-method-title">
          <div className="landing-section-heading landing-heading-split">
            <h2 id="landing-method-title">Every answer shows you the page.</h2>
            <p>Put your PDFs, lecture notes and web links in one notebook, then ask. Comtus answers from your material and marks the line it used, so you can check it yourself.</p>
          </div>
          <EvidenceDemo />
        </section>

        <StudyFieldGuide />

        <section id="study-plan" className="landing-section landing-container landing-tonight" aria-labelledby="landing-plan-title">
          <div className="landing-section-heading">
            <h2 id="landing-plan-title">Know what to study tonight.</h2>
            <p>Set your exam date and practise. Comtus keeps score by topic, brings a card back when it is due, and picks the topic that needs you most.</p>
          </div>
          <figure className="landing-plan-sheet">
            <div className="landing-plan-head"><strong>Pharmacology</strong><span>Board exam in 24 days</span></div>
            <dl>
              {TOPICS.map(({ name, right }) => (
                <div key={name}>
                  <dt>{right < 5 ? <mark>{name}</mark> : name}</dt>
                  <dd>
                    <span className="landing-plan-bubbles" aria-hidden="true">
                      {Array.from({ length: 10 }, (_, i) => <i key={i} data-shaded={i < right} style={{ "--i": i } as CSSProperties} />)}
                    </span>
                    <span>{right} of 10</span>
                  </dd>
                </div>
              ))}
            </dl>
            <p className="landing-plan-next"><strong>For today</strong> Review 12 cards, then five questions on dosage calculation.</p>
            <figcaption>A sample notebook.</figcaption>
          </figure>
        </section>

        <section id="model-access" className="landing-section landing-pricing" aria-labelledby="landing-access-title">
          <div className="landing-container">
            <div className="landing-section-heading landing-heading-split">
              <h2 id="landing-access-title">Claude when it counts, paid once.</h2>
              <p>{trialEnabled() ? "After the trial, keep studying with a pass. " : ""}A pass covers Claude Opus 5.6, Sonnet 5.6 and GPT 6.3 Astra. Pay through PayPal. A pass never expires and never renews itself.</p>
            </div>
            <ul className="landing-passes">
              {STUDY_PLANS.map((plan) => (
                <li key={plan.id} data-popular={plan.popular}>
                  <h3>{plan.name}{plan.badge && <mark>{plan.badge}</mark>}</h3>
                  <p className="landing-pass-price"><strong>${plan.amount}</strong><span>first time, then ${Number(plan.regularPrice)}</span></p>
                  <p>{plan.desc}</p>
                  <Link to={`/checkout?plan=${plan.id}`} className={`btn btn-md ${plan.popular ? "btn-primary" : "btn-secondary"}`}>Choose {plan.name.replace(" Pass", "")}</Link>
                </li>
              ))}
            </ul>
            <p className="landing-passes-note">{FIRST_TOPUP_OFFER} <Link to="/checkout" className="landing-text-link">See study passes</Link></p>
            <div className="landing-access-notes">
              <div>
                <PlugsConnected size={ICON.xxl} aria-hidden="true" />
                <h3>Already pay for a model?</h3>
                <p>Connect OpenRouter, or add your own provider key at the desk under AI{" "}Models. That provider’s prices and limits apply.</p>
                <Button variant="secondary" loading={connecting} onClick={() => void connectOpenRouter()}>Connect OpenRouter</Button>
                {connectionError && <p className="landing-connection-error" role="alert">{connectionError}</p>}
              </div>
              <div>
                <HardDrives size={ICON.xxl} aria-hidden="true" />
                <h3>Your notes stay with you.</h3>
                <p>Notebooks and files are kept in this browser. When you ask a question, that question and the matching source text go to the model you chose.</p>
                <Link to="/privacy" className="landing-text-link">Read how your data is handled</Link>
              </div>
            </div>
          </div>
        </section>

        <DesktopSection />

        <section id="faq" className="landing-section landing-container landing-faq" aria-labelledby="landing-faq-title">
          <div className="landing-section-heading"><h2 id="landing-faq-title">Before you start</h2><p>Need a hand? <Link to="/study-companion" className="landing-text-link">Read the study guide</Link> or <button type="button" className="landing-text-button" onClick={() => setOnboardingOpen(true)}>set up your desk</button>.</p></div>
          <div className="landing-faq-list">
            <details><summary>What can I bring into a notebook?<CaretDown size={ICON.lg} aria-hidden="true" /></summary><p>You can import PDFs, Word documents, plain text and Markdown, paste your notes, or add a web link. Keep related materials together so your questions and practice stay connected to the same subject.</p></details>
            <details><summary>What does Comtus cost?<CaretDown size={ICON.lg} aria-hidden="true" /></summary><p>The notebook stays on your device and needs no Comtus account. Hosted Claude Opus 5.6, Sonnet 5.6, and GPT 6.3 Astra are sold as one-time PayPal passes, starting at $3 for a first top-up. You can also connect OpenRouter or your own provider key in AI Models.</p></details>
            <details><summary>Do I need an AI account to get started?<CaretDown size={ICON.lg} aria-hidden="true" /></summary><p>You can open the desk and organise a notebook before connecting a model. {trialEnabled() && "With a source added, you can try a summary and practice questions in chat. "}For ongoing AI access, choose a hosted Claude pass, OpenRouter, or your own provider key in AI Models.</p></details>
            <details><summary>How do I check an answer?<CaretDown size={ICON.lg} aria-hidden="true" /></summary><p>Follow an answer’s citations to the supporting text in your sources. AI can still make mistakes, so check important claims against the original material. Your source is always part of the study process.</p></details>
            <details><summary>Can I use it for exam preparation?<CaretDown size={ICON.lg} aria-hidden="true" /></summary><p>The desk includes quizzes, mock exams, flashcards, and study guides. Build practice from your own review materials and use the answer explanations to revisit difficult topics.</p></details>
            <details><summary>Will my notebooks appear on another device?<CaretDown size={ICON.lg} aria-hidden="true" /></summary><p>Notebooks stay on this device by default. In Settings, open Your data to pair a notebook with another device using a private sync code. Export a backup to keep a separate copy. Clearing browser storage can remove your local study data.</p></details>
            <details><summary>Is there an app to install?<CaretDown size={ICON.lg} aria-hidden="true" /></summary><p>Yes. Comtus Desktop for Windows and macOS is a download in the desktop section above. A setup guide inside the app can connect Ollama so a model runs on your own machine. Hosted Claude remains a one-time pass in either the web or desktop app.</p></details>
          </div>
        </section>

        {/* The page ends where it began: back at the desk, with the next chapter. */}
        <section className="theme-desk landing-closing" aria-label="Get started">
          <div className="landing-container landing-closing-inner">
            <p>Start with one chapter.</p>
            <Link to="/studio" className="btn btn-primary landing-open-desk">Open the desk</Link>
          </div>
        </section>
      </main>
      <Footer />
      <OnboardingModal isOpen={onboardingOpen} onClose={() => setOnboardingOpen(false)} />
    </div>
  );
}
