# Comtus — Brand Kit

> The essential brand kit. Every design decision in the product defers to this file.
> An answer sheet under a green desk lamp: white paper, black marks, bottle-green
> ink, and one yellow marker for the line that matters.
> The site, the web app and the desktop app share this language.
>
> Direction set 2026-12-30. It replaces the parchment and brass look described in
> `docs/superpowers/specs/2026-09-04-frontier-study-desk-design.md`.
> Live color values and contrast contracts belong to `src/styles/tokens.css`.

---

## 1 · Name & Story

**Comtus** — from Latin *comptus*: "adorned, polished, refined; carefully arranged."
Past participle of *comere*, "to care for, to arrange." Kin to *computus*, the medieval
scholarly discipline of careful reckoning.

**The story we tell:** study is a craft. Rough thought — highlights, half-questions,
messy notes — is worked and reworked until it shines. That work happens in one place:
a desk with the lamp on, everything quiet except the thinking.

- **Keystone tagline:** **Rough thought, polished.**
- **Supporting line:** Study in a warmer light.
- **Pronunciation:** KOM-tus

---

## 2 · Motif: the answer sheet, the marker and the desk

Three images carry the whole identity:

1. **The answer sheet**: where study is tested. A square white sheet with a row of
   black timing marks along its top edge, lettered bubbles you shade, and scores
   shown as shaded bubbles instead of percentages alone.
2. **The marker**: one yellow highlight on the thing that matters: the cited
   passage, the exam date, the cards due today. If two things on a screen are
   yellow, one of them is wrong.
3. **The green desk**: a flat band of bottle green under the lamp. It opens the
   landing page, the shelf and the notebook header, and closes the landing page.

**Paper is square, marks are round.** Sheets use `--radius-sheet` (4px). Buttons,
chips, bubbles and switches are pills and circles. Fields sit between, at 8px.

---

## 3 · Palette: Daylight & Lamplight

One master palette, defined once in `src/styles/tokens.css`. Hex literals are
legal there and nowhere else under `src/`. Everything else reads `var(--token)`
or derives with `color-mix()`. `src/styles/tokens.test.ts` and
`src/styles/contrast.test.ts` enforce both halves of that rule.

Daylight lives on `:root`; Lamplight overrides only what changes. The token names
are older than the palette: `--brass` is the action ink, whatever its hue.

| Token | Daylight | Lamplight | Role |
|---|---|---|---|
| `--ground` | `#F1F4EF` | `#0B1411` | page ground |
| `--surface` | `#FFFFFF` | `#121E19` | sheets, panes, composer |
| `--raised` | `#E4EBE4` | `#1A2923` | hover, tracks, chosen rows |
| `--ink` | `#0F1F19` | `#EAF2EC` | primary text, shaded bubbles |
| `--muted` | `#4F5F57` | `#9BB0A5` | secondary text, labels |
| `--hairline` | `rgba(15,31,25,.12)` | `rgba(234,242,236,.10)` | dividers |
| `--hairline-strong` | `rgba(15,31,25,.24)` | `rgba(234,242,236,.20)` | borders on controls |
| `--brass` | `#0D5540` | `#F4CF57` | action: bottle green by day, lamp yellow at night |
| `--brass-deep` | `#083A2C` | `#D9B13A` | pressed fill |
| `--brass-pale` | `#F7D154` | `#FBE08A` | the marker, always a fill |
| `--leather` | `#1B1A08` | `#1B1A08` | text on the marker and on candle |
| `--sage` | `#1B7044` | `#7ED3A0` | correct, verified |
| `--rust` | `#B23A2B` | `#F0887A` | incorrect, error, delete |
| `--candle` | `#F7A23B` | `#FFB454` | milestone fill |
| `--moon` | `#4A5F73` | `#A9BCCD` | reasoning: the thinking drawer |

Rules the values depend on:

1. **`--brass` is the only accent for action.** Sage and rust carry *state* and
   always come with a mark or a word, never colour alone.
2. **Text on a `--brass` or `--brass-deep` fill is always `--ground`**, in both
   themes. `--brass-deep` is the pressed fill, never a text colour.
3. **`--brass-pale` is a highlighter.** It is a fill behind `--leather` text and
   never a text colour. It marks evidence or the one thing due next.
4. `--candle` is a fill only. `--sage`, `--rust`, `--moon` and `--brass` are
   sized to work as text and icons.
5. **The green desk is `.theme-desk`.** The class swaps the tokens for a band of the
   page, so every control inside it recolours itself. Do not style controls by hand
   for the band.
6. Elevation is declared once: sheets take `--elev-card`, controls take a 1px
   hairline. No glows, no gradients, no coloured halos.

### Material

The sheet and the desk live in `src/styles/paper.css`. Both are flat: the old
fibre, mottle and dither textures read as dirt behind small text. Depth comes from
surface steps and one thrown shadow.

### Pixel Artwork

The 16-bit illustration layer — Compad, the sprites in
`src/components/pixel/` — is the one place raw hex is allowed outside
`tokens.css`, because for a sprite the colour *is* the asset. It is gated to
that role by an explicit allow-list in `src/styles/palette.test.ts`.

---

## 4 · Typography

All families are self-hosted via `@fontsource`. No Google Fonts CDN.

Bricolage Grotesque Variable (`--font-display`, the `font-display` utility) carries
headings, titles and figures. It is set heavy and slightly narrow, like the title
of an exam paper: weight 700 to 800, `font-stretch` 77% to 92% (narrower as it gets
larger), tracking about -0.015em. Never set a title below weight 650.
Instrument Sans Variable (`--font-ui`) carries navigation, forms, actions and
interface copy.
Literata Variable (`--font-read`) carries long reading: answers, sources, passages,
quiz questions and quotes.
JetBrains Mono is reserved for keys, ids, transfer codes and code. Pixelify is an
optional accent. Reading size adjusts source text and answers while interface
controls keep their size.

The interface ladder, smallest first: `text-label` 13px, `text-small` 14px,
`text-body` 15px, `text-lead` 16px, `text-heading` 17px, `text-title` 22px,
then `text-display`. Nothing is set smaller than `text-label`. `src/styles/scale.test.ts`
holds arbitrary pixel sizes outside the landing at zero.

Labels are sentence case in the UI face. There are no kickers above headings, no
numbered sections and no single italic word inside a heading: size and weight carry
the hierarchy. A badge is `text-label font-semibold` on its tone. Uppercase survives
only where the thing itself is capitals, such as a transfer code.
`src/styles/tells.test.ts` holds the count.

Answers are typeset like a book. A citation is a superscript figure in the action ink, set in the
UI face, that hugs the word it cites; marks written side by side share one
superscript ("1,2"). The brackets stay in the text for copying and for screen
readers but are hidden from sight. Tables are booktabs: a heavier rule above
and below, hairlines between rows, no vertical rules and no caps headers.

Icons are one family (Phosphor) on one scale: `--icon-xs` 12px through `--icon-3xl`
32px, exported as `ICON` from `src/ui/iconScale.ts`. The smallest step is for a
micro-badge only; a functional icon starts at 14px, and a button icon at 16px.
The pixel sprites in `src/components/pixel/` are artwork, not interface icons, and
keep their own sizes.

Landing scale: hero `clamp(2.8rem, 7.5vw, 6.8rem)` · section titles `clamp(2.1rem, 4.6vw, 3.8rem)` · statement `clamp(2.4rem, 6vw, 5.2rem)` · body 16px.
These live as `--text-landing-hero` / `--text-landing-section` / `--text-landing-statement` in
`src/index.css`. Use the token; do not hand-roll another `clamp()`.

---

## 5 · Motion & Touch: marks being made

What moves is what a pen, a marker or a pencil would do: a phrase is highlighted, a
bubble is shaded, a rule is drawn, a sheet is laid down. Nothing glows, floats or
follows the pointer.

- **Hover and press** (`src/styles/lamp.css`), one language for every control:
  - Hover lays a flat 5% wash of ink over the control. Keys (buttons and chips) also
    lift 1px onto a thin ledge. Rows and track options stay where they are.
  - Press sinks the key 1px into an inset shadow. The label never changes colour or size.
  - Primary buttons deepen to `--brass-deep`.
- **Chosen states**: a chosen row is a filled row; a chosen segment is white paper on
  a grey track. Never a stripe down one edge of a rounded box.
- **Card lift (`.card-paper-curl` / `.card-book-press`)**, `src/styles/paper.css`: a
  hairline frame, a soft shadow below, a 1.5px lift on hover, a 1px press.
- **Organic & Stepped Animations** — the vocabulary that actually ships:
  - `@keyframes breathe`: ambient pulse, the globe while a web search runs.
  - `@keyframes think-shimmer`: moon light passing over "Thinking…" while the model reasons.
  - `@keyframes citation-spotlight` / `cite-bloom`: a citation settling onto its passage, decaying over `--dur-settle`.
  - `@keyframes rise-in` / `fade-in` / `pop-in`: entrances. A short rise with a fade, never a scale — a panel that grows from 96% is a generated-UI tell.
  - `@keyframes ink-in`: while an answer streams, each block the model starts settles in with a fade and a 4px rise (`.md-live`, the streaming slot only, so a finished answer never replays). Minimal fades it in place; None shows it at once.
  - Keyframes never overshoot, the same rule the springs follow: `chip-pop` settles at its resting size without passing it.
- **Glass for floating layers only (`.glass`, `src/index.css`)**: frosted paper
  for the layers that float over the desk: Compad's panel and speech, the focus
  timer, the milestone toast. Panes, cards and dialogs stay opaque paper. Glass
  falls back to `--surface` without `backdrop-filter` and under
  `prefers-reduced-transparency`. Neumorphism is out: it fails contrast and
  reads as plastic, not paper.

### The lamp

- **The lamp switch** is the theme control on the landing nav, the shelf and the
  desk header. Daylight with the lamp off, Lamplight with it on. Going to
  Daylight, the new page spreads out of the lamp in a circle; going to
  Lamplight, the old page gathers back into it (a view transition, 700ms). At
  Minimal the browser cross-fades; at None, and without view transitions, the
  theme changes in one frame. Hovering tilts the shade a few degrees.
- **Loose sheets (`.sheet-loose`, `src/ui/ui.css`).** Paper you can pick up lies
  at a small angle (`--tilt`, `--drop`) and squares up and lifts under the pointer
  or focus. Daylight shows it with the thrown shadow, Lamplight with a hairline.
  Used for a notebook's three ways in. Reduced motion lays them flat.
- **Changing mode lays a different sheet down**: the mode switch's raised tab
  slides to the mode you pick, and the new view settles in with a short rise.
- **Dropping a file** raises a dashed brass sheet over the desk, and the empty
  source stack fans out to show where the reading will land.

### Study feedback, marked like an answer sheet

The same bubbles run through the whole product (`src/studio/generators/study-feedback.css`
for answers, `ScoreBubbles` in `src/studio/StudyDashboard.tsx` for scores).

- Each option starts with a lettered bubble. Picking it shades the bubble in ink.
  Checking turns the right one sage with a drawn check (`InkMark`, `src/ui/InkMark.tsx`)
  and a miss rust with a drawn cross. Nothing shakes, pops or scales.
- A score is ten bubbles, shaded to the nearest tenth, always next to the figures.
- A finished quiz shows its score inside a ring drawn to the score, sage for a
  strong pass, the action ink in the middle, rust when low.
- Every mark is complete at rest. Only the Full budget draws it in.

### Motion Budgets — Full, Minimal, None

The student picks a budget in Settings. It is a real setting, not a label.

| Budget | Ambient loops | Entrances | Direct feedback |
|---|---|---|---|
| **Full** | run | rise and fade | kept |
| **Minimal** | rest in their calm state | fade in place, no travel | kept |
| **None** | rest | none | instant |

A press still reads as a press at Minimal: removing feedback makes the desk
feel broken, and only decoration is worth removing. At None every state change
lands in one frame, and the change still shows through colour, border and
position. The budget lives on the document root as `html[data-motion]`, and the
OS "reduce motion" preference collapses the budget to None.

Informational loops — the button spinner, the skeleton shimmer, the toast
fuse, progress bars — keep running at every budget. They carry information,
not decoration.

### Reduced-Motion Standards (Three Tiers)

The OS preference is the backstop under the budget above.

1. **Tier 1 (Ambient loops)**: Ambient loops (`breathe`, `send-halo`,
   `bar-sheen`, the thinking shimmer, the waiting dots, the
   answer's ink caret) stop immediately and rest visibly in their calm state.
   While an answer streams, one of them runs at a time: the shimmer while the
   model reasons, the dots before anything arrives, the caret while it writes.
2. **Tier 2 (Entrances & Shifts)**: Entrances keep a quiet opacity fade without
   translation, scale, or parallax. Ink-press and paper-curl transitions collapse
   to zero delay.
3. **Tier 3 (Backstop)**: Any missed continuous animation resolves in a single
   frame. State changes remain visible via instantaneous color and border
   adjustments.

### Landing scroll motion

The public pages animate with native scroll timelines (`animation-timeline`), so a
visitor can scrub every reveal and nothing is hidden at rest. The rules this depends
on live in `src/styles/landing-motion.test.ts`. On the home page at the Full budget,
and only with a mouse or trackpad, Lenis weights the wheel (`src/landing/useSmoothScroll.ts`).

- The headline is set line by line, the marker is drawn across "knowing it.", then
  the lamp comes on over the sample exam.
- The sample exam is real: picking an answer shades its bubble, then the line from
  the chapter that settles it is highlighted. Four questions end in a score.
- Rules are drawn and topic bubbles are shaded as they are read.
- A thin line along the foot of the navigation bar shows how far down the page the
  reader is.
- With the motion budget at Minimal every entrance fades in place and nothing
  is drawn. At None, and under the operating system's reduced-motion setting,
  the page is the finished static page from the first frame.

### Forbidden Motion (never ship)

- **Wand-cast / wand mode** — no second cursor tool, no restoration spell.
- **Burnable type** — no charred-ash text states, no ignite-to-ash keyframes.
- **Combo streaks / FIRE states** — no `xN Combo` badges, no streak flames.
- **Confetti, spark showers, spark bursts on click** — buttons press; they do not erupt.
- **Screen shake** — the desk never shakes, at any intensity.
- **CRT overlays / obvious scanlines**. Surfaces are flat.

---

## 6 · Voice

A warm scholar, not a hype startup. Second person. Plain, precise words. No exclamation marks in product UI. Never "revolutionary", "supercharge", "unleash".

- Buttons are verbs: "Open the desk", "Add sources", "Grade my essay".
- Empty states teach: "Add a source, then ask a question about it."
- Errors are honest and calm: "The ink ran dry — check your API key and try again."

---

## 7 · Product Principles

1. **Keep evidence in reach** — make sources and citations easy to inspect. Encourage checking important answers; never promise that a model cannot make mistakes.
2. **Thinking is visible** — reasoning is a first-class UI surface, not a loading spinner.
3. **Local first** — notebooks, sources, and history live on the user's device (IndexedDB). AI requests send relevant material and authentication to the chosen provider, directly or through the configured relay.
4. **Craft is the feature** — the tool should feel like a well-bound book: quiet, precise, warm under the hand.

---

## 8 · Desk Life & Landing Specifications

- **Landing page**: one promise, one action ("Open the desk") and the product itself:
  a sample exam the visitor can sit. Then one idea per section: answers show their
  page, what to study tonight, what a pass costs, questions. Label sample content,
  citations and practice feedback as samples. Explain local storage and provider
  access accurately. Setup is optional.
- **Shelf** (web and desktop): the green desk with the notebook you left open as the
  sheet on it, and what is due today beside it. Notebooks are bound covers in a grid
  or plain rows in a list. The desktop app reuses the same card (`NotebookCard`).
- **Notebook**: a green header with three modes (Understand, Chat, Practice), the
  conversation as one white sheet, and plain rows with hairlines on either side.
  Below 1024px the tab bar at the foot of the page replaces the mode switch and one
  pane shows at a time. Keep source search separate from inclusion; welcome copy
  reflects available sources. Preserve saved-work Undo and keyboard pane resizing.
- **Practice**: one sheet with timing marks in the middle. Before a round starts, the
  sheet offers the round and shows where the student stands, weakest topic first.
- **Shared controls**: Reuse `src/ui`, native labels, visible focus, and generous touch
  targets. Avoid duplicate controls, inactive feature teasers, and decorative telemetry.
- **Companion**: Compad is a sage notebook character with cream page edges, a gold
  bookmark, and an ink face. Optional in active notebook workspaces, including mobile
  Sources and the desk. It rests in a lane the workspace reserves for it, clear of
  the conversation and the composer; on a phone the lane is a strip above the pane
  tabs. Then preserve the user's chosen placement and size within the viewport.
  Offer direct dragging, resizing, keyboard controls, and a position reset. Its
  compact chat shares the notebook conversation, draft, model, and sources. Keep the
  library free of the companion.
- **Compad reactions**: Compad answers what the student does, not a timer. It
  lifts under the pointer, tilts when dragged, and reacts to study cues sent with
  `cueCompad()` (`src/lib/activity.ts`): a right or missed answer, a card flipped
  or recalled, a finished deck or quiz, a focus session starting or ending. Lines
  are short and calm and never scold a miss. While a dialog is open and Compad is
  clear of it, Compad shows above the dim but takes no clicks.
- **Focus timer**: A pomodoro in the notebook header (`src/studio/FocusTimer.tsx`,
  logic in `src/lib/pomodoro.ts`). It runs on a deadline, so a reload or a sleeping
  tab keeps true time. Each phase waits for the student to start it. Four kept
  sessions earn a long break. Kept sessions feed milestones; a skipped one does not.
- **Milestones**: Marks of study craft (a first recall, a kept session, a full
  round), never streaks, XP or guilt.
- **Themes and motion**: Preserve Daylight, dark Lamplight, reading size, and reduced
  motion. Motion helps track a change and always leaves content immediately usable.
