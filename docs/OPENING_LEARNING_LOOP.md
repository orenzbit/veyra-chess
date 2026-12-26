# Opening learning loop — why it feels good, and how Veyra implements it for every opening

Date: 2026-12-26. Method research only: no competitor lines, text, course structure, branding or assets were
copied. The implementation below is original Veyra code driven by Veyra's own repertoire data.

## What was observed (played, not marketing)

A competitor opening unit was played end to end on the web with a synthetic free account, and Veyra's
Najdorf/Dragon training was played on the beta with the synthetic test user. Observed competitor rhythm:
intro → learn with the move shown → practice with no help → wrong move shows red vs green and must be
corrected → review only the hardest positions → reconstruct the whole variant unaided → completion.
Observed Veyra rhythm before this change: a flat line list; learn (read/step), practice and "test me"
that behaved almost identically; a hint that revealed the move immediately; no unaided stage, no
hardest-moves return, no reconstruction; guided lessons rich in Hebrew but uneven per line.

## Why that rhythm feels good (inferred mechanisms, mapped to design decisions)

| Feeling | Mechanism | Veyra design decision |
|---|---|---|
| "I always know what to do next" | One obvious next action; the stage name is the instruction. Choice load is near zero inside a unit. | Stage pills (למד / תרגל בלי עזרה / המסעים הקשים / שחזר) always visible; one primary action; the open line list stays outside the unit. |
| Momentum | Short stages, each ending is a small win; progress bar moves at every boundary, not only at the end. | Progress is weighted across stages, so finishing Learn visibly moves the bar; decisions-left counter shrinks. |
| Competence | First pass cannot fail (move shown), second pass proves recall. Success is earned in steps. | Learn shows the move and the learner plays it; Practice removes help; Reconstruction proves the whole line. |
| Mistake safety | A wrong move is information, not punishment: immediate red marker, forced correction, then the position returns later. | Wrong move never advances and does NOT reveal the answer: red marker + one retry sentence only. The line move (text + green markers) reveals at hint 3 or after two failed tries at that decision, so graded hints keep their value; the ply joins the hardest-moves queue. |
| Memory effort that sticks | Retrieval practice (recalling beats re-reading) plus immediate feedback; failed items return sooner. | Unaided practice + hardest-moves review + full reconstruction; hint use also queues the position for review. |
| Curiosity without overwhelm | A recommended path suggests what is next, while freedom remains. | Soft recommended order (starred core, then shorter lines) with a ▶ next marker; nothing is locked. |
| Completion | A clear finish line and a named next step prevent the "now what?" drop. | Completion panel with next-line suggestion, repeat, or back to lines; learned mark only after a nearly clean reconstruction. |
| Immediacy in Hebrew | Full Hebrew UI removes translation friction at the exact moment of effort. | All loop UI and feedback in Hebrew (English when the site language is English); SAN stays Latin notation. |
| Return tomorrow | Streak/goal framing turns one unit into a habit. | Existing opening streak and core-line completion remain the long loop; the unit is the short loop inside it. |

Learning-science anchors are general, not chess-specific RCTs: retrieval practice with feedback
(Rowland 2014 meta-analysis) and distributed practice (Cepeda et al. 2006) are robust; exact intervals
here are heuristics. This unit implements within-session retrieval and mistake return; between-days
spacing remains the existing mistake-review/streak systems' job.

## Implementation (generic, every opening)

`src/opening-loop.ts` is a pure state machine driven only by a line's SAN list and the trained side:
`learn (shown card) → "הבנתי" understood gate → practice → review → reconstruct → complete`. A messy reconstruction loops through review once
more, then reconstructs again, so the unit always terminates. Graded hints cost 1/2/3
(idea → piece/area → move) and queue the position for review. `scripts/check-opening-loop.mjs` sweeps
all 77 repertoire openings / 1,822 lines through the loop and verifies mistakes reach review.

Flow as the owner described it: first the line is shown as a card (name, idea, full move list) and
the learner plays each shown move; then a prominent **הבנתי** ("understood") button gates entry to
flashcard-style recall — practice, hardest moves and reconstruction run as one focused card (lists
collapsed, board centred, one prompt, one progress bar), not buried in the line list.

The openings page (`src/main.ts`) wires the loop to the existing board input, so drag, tap and keyboard
moves share one verdict path. Unit state persists locally per user/opening/line and resumes where the
learner stopped; existing progress IDs (`op.id/line.id`), core-line completion and the opening streak
are unchanged. The learned mark now requires completing the unit with a nearly clean reconstruction
(≤1 reconstruction mistake, hint cost ≤6), which is stricter and more honest than finishing one pass.

## Known gaps / next iterations

- Per-move Hebrew explanations exist only where line comments/explanation data exist; elsewhere the
  why-sentence falls back to an original generic idea hint. Expanding explanation coverage is content work.
- No between-days spaced queue for opening lines yet (within-unit review only).
- No personalization from imported games; that needs data, permissions and privacy design.
- Guided lessons (`src/opening-session.ts`) remain a separate, richer path; unifying their feedback
  with the unit loop is a follow-up, not a prerequisite.
- Line list / opening names i18n and grouping remain as-is (follow-up); during a unit the lists collapse
  and the board scrolls into view so the unit is the whole screen.
- Promotion in the unit uses a plain visible picker (only for a legal promotion; Escape/backdrop/cancel
  closes it). The vendor dialog could stay invisible in a pending state while blocking board input.

## Illustration / visual language (observed vs Veyra)

Observed in the played competitor unit: the board is the hero; one green arrow shows the taught move;
a wrong move gets a red arrow against the green one; text is a short Hebrew intro and a short mistake
sentence; a top progress bar and stage wording ("now practice without help", "now review the hardest
moves", "now reconstruct") carry the flow; what is NOT shown matters as much — no engine numbers by
default in the learn flow, no long explanation per move, no competing panels, no choice inside the unit.

Veyra before: board plus line list, learn panel, move list, idea text, guided panel with question,
reason, hints, counters, championship details and transfer challenge — several text layers competing
with the board, descriptions in English inside a Hebrew UI.

Veyra loop visual rules implemented: stage pills + one progress bar above the board; in Learn, green
origin frame + target circle on the board and one "שחק: <move>" line; on a mistake, only a red filled
target for the played move (green line-move markers appear only when the answer is revealed: hint 3 or
two failed tries); feedback sentence under the board;
nothing else speaks during the unit. Markers use the vendored cm-chessboard Markers extension with
auto-markers disabled, so exactly one idea is drawn at a time.

## Coach diagnosis: why the Veyra coach "fucks my brain every time"

Owner's words: «המאמן של ויירה מזיין לי תמוח כל פעם מחדש». Evidence in the guided lesson
(`src/opening-session.ts` + `guidance()` in `src/opening-path.ts`):

- It speaks before every decision (a generated question), after every correct move (a generated
  reason), and after every opponent move (another reason) — three text events per move pair.
- Reasons are templated geometry ("the knight moves from X to Y in order to attack…") plus extra
  clauses; they describe the move instead of naming one plan, and repeat in the same voice forever.
- Correct moves auto-advance after ~1.7s while text is still being read; wrong moves open engine
  evaluation, alternative lines and buttons — the flow stops for a lecture at the exact moment of error.
- Counters, route menus, championship samples, transfer challenges and details panels compete with
  the board; Hebrew UI mixes with English opening names/descriptions.
- Praise/status language is evaluative and constant, so it stops meaning anything and starts nagging.

Contrast observed: visual first (red vs green), one short Hebrew sentence, forced correction by
action, no lecture, no engine numbers by default, silence when things go right.

### Coach rules (implemented in the opening loop; wider coach = follow-up)

1. The board speaks first: one visual idea at a time (green line move, red mistake). Text is backup.
2. Coach may speak only at: stage change, mistake, requested hint, completion. Silence on ordinary
   correct moves — the board advancing is the feedback.
3. Max one sentence, ~16 words, one idea. No templated move geometry, no repeated explanation.
4. No engine evaluation numbers by default in the loop; evaluation belongs in analysis, on request.
5. Never block flow except mistake correction, and correction is by playing the move, not by reading.
6. Praise sparingly: stage completion and unit completion only.
7. Hebrew first in Hebrew UI; SAN notation stays Latin; no English description inside the unit.
8. Hints are graded and costed (idea → piece/area → move), never a free full answer or full analysis.
   A mistake alone never reveals the move — otherwise hints 1–2 are worthless. Hint 1 uses the line
   note when present, else an area-specific idea; hint 2 names the piece, its square and the area.
9. What is NOT shown is a feature: no counters shouting, no samples, no challenges inside the unit.

Follow-up flagged for PR: apply the same rules to the guided lesson coach and the wider coach panels
(question/reason frequency, auto-advance timing, engine numbers, Continue steps). That is a larger
surface than openings and should be iterated separately with the owner.

## Pilot order

Pilot line for parent browser validation: Sicilian Defence → ⭐ Najdorf (5…a6) core line →
"התחל יחידה" — play Learn (green markers), Practice unaided (deliberate wrong move, graded hint),
Hardest moves, Reconstruct, completion/next. The generic engine already sweeps all 77 openings /
1,822 lines in checks, but the feeling must be validated on the pilot first; parent browser feedback
drives at most two improvement iterations before the rules are declared final for all openings.

## Iteration 3 — immersive board + reliable input

Browser play-test of iteration 2 found the unit board ~240px with invisible coordinates,
unreliable drag/click (visually correct captures such as cxd4 not advancing), and vertical
stretch outside the unit. Root causes: stacked paddings (content gutter + panel 24px + board
wrap 24px) plus a 520px cap and a 300px reserved loop panel shrank the board on narrow
screens; coordinate font-size was set inline from board scale (~7px) overriding CSS; and
vendor move input hit-tested via `e.target`'s `data-square`, so pointers over pieces/markers
or a resized SVG could resolve to the wrong square or none.

Fixes: every openings view (browse/learn/unit/guided lesson) uses a large square board —
`min(92–97vw, 100vh − controls, 840–860px)`, vh not dvh so mobile chrome never rescales it —
with compact controls, secondary/collapsed lists, hero hidden during a unit, and coordinates
at clamp(11px, 2.4vw, 17px) with a contrasting stroke (h→a / 1→8 from Black's side). Boards
are square everywhere (`aspect-ratio:1/1`, height auto, no stretch from grid/flex parents).
Vendor input now maps pointer coordinates through the rendered board rectangle
(`squareFromPoint`, unit-tested both orientations incl. cxd4 and out-of-board = input miss,
never a judged mistake). The הבנתי gate keeps the final line position on screen; the board
resets only after confirmation. A dirty reconstruction explains in Hebrew why it loops back
through hardest moves before reconstructing again.
