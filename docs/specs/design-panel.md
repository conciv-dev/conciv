# The design panel

Written 2026-12-26, after the first one was built and thrown away.

## What happened, so it does not happen again

A layers tree shipped and the maintainer used it. His words: _"the worst UI I have seen ever"_,
_"unusable in every way"_. It was approved by an orchestrator who had never put a mouse on it — only
read a lane's static screenshots. Every defect he found in two minutes needed a pointer and ten
seconds: a hover that moved the tree out from under the cursor, rows with their glyphs clipped, a
`JSON.stringify` rendered beside a sentence, a panel that flickered, `1 roots`, and two hundred red
boxes of equal weight over the page.

The brief it was built from said _"it has to look good"_. That is an assertion, not a spec. This file
is the spec.

## What the reader wants

One question: **what does this page get wrong against its design, and where do I fix it.**

Not "show me the object graph". The thing that was built was an object browser — every node, every
layer, equal weight, a tree to navigate. Nobody arrives with a question that shape.

So the panel is a linter's output, not an inspector.

## The four states

**Nothing drawn by default.** The page is the page. An overlay that greets a reader with 202 boxes
has told them nothing, and 97 design boxes plus 105 page boxes is what the first one did, because it
drew everything it had paired.

1. **Unchecked** — nothing has run on this route. Say so, and what to do.
2. **Clean** — _no departures_. The reader closes the panel. This state must be as easy to reach and
   as unambiguous as the others; a tool that cannot say "nothing is wrong" clearly is not trusted
   when it says something is.
3. **Findings** — one line: _3 departures_, then three of them. Each is **one sentence and a place**:

   > The plan card's radius is 14px. The design states 8px, which this project calls
   > `--radius-badge`. `src/components/ui/card.tsx:6`

   That sentence already exists — it is the hint's own `why`, and `design_check` composes it.
   Rendering `JSON.stringify(finding.states)` beside it, which is what the first one did at
   `overlay-panel.tsx:371`, is a debug print reaching a reader.

4. **One picked** — **one box**, on the one node, with its sentence and its source line. Not its
   siblings, not its layer, not the pairing.

## Everything else is behind a switch

The layers, the tree, the per-layer toggles, the pairing's own account of itself — all of it is a
real answer to a real question, and none of it is the first thing. It lives behind a deliberate
flip, not in the reader's way.

## Rules this panel answers to

- **A hover in the panel never re-lays out the panel.** The first one ran `treeOpenedTo` on a value
  that a row's own `onRowEnter` wrote, so hovering a row moved it out from under the pointer. If the
  panel opens itself to reveal something, it does so only for a node picked **on the page**, and the
  store must be able to say where a pick came from.
- **Nothing a reader sees is a stringified object.** If a kind has no sentence, that is a gap to
  report, not a reason to print its fields.
- **No internal vocabulary.** `unsought`, `untargeted`, `unscored` are how the tool answers itself.
  A reader gets a sentence or nothing.
- **A row fits its line**, at every depth, in both themes, measured rather than eyeballed.
- **One scroller.**
- **Plurals agree.**
- **Default to quiet.** Where something must be drawn, a node with a violated finding is
  distinguishable from one the tool merely looked at. Equal weight on everything is the same as
  saying nothing.

## How it is proved

**With a pointer.** `user-event` dispatches without hit testing, so it cannot see a feedback loop or
a row replaced between pointerdown and pointerup — the two defects that mattered most here. Playwright
`page.mouse`, moving between rows, hovering boxes on the page, scrolling, resizing.

A screenshot is not proof. For each rule above, the proof is the trace, the measured box, or the
failing-then-passing check.

**And whoever accepts it uses it**, before saying it works.
