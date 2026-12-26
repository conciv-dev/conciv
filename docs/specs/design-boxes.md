# One part: the design's boxes, drawn on the page

Every behaviour, written before any code. Nothing here is a hint; a behaviour not listed is not
built, and a behaviour listed and not met is not done.

## What this part is

The design's nodes, drawn as rectangles over the live page, where the pairing says each one lands.

**That is all it is.** No hover card. No click. No node facts. No difference. No live push. No panel
of counts. Those are later parts and are out of scope here, however small they look.

## Why so small

Four attempts shipped and all four were unusable. Each lane measured hard and proved true things —
97 boxes at three weights, 1:1 natural size on 100 pictures, a 116 ms push — while the thing itself
could not be used, because none of those facts is _a person can use this_. One of those proofs was
the bug: drawing every picture at its natural size is what produced the double-vision.

So: one part, specified, verified by a person, then the next.

## The states, all of them

1. **No pairing on this route.** Nothing is drawn. One sentence says the route has not been paired
   and what makes a pairing happen. Not an empty panel, not a spinner.
2. **A pairing exists.** The boxes are drawn. This is the whole working state.
3. **A pairing exists but the design named no node here.** Nothing is drawn, and one sentence says
   the pairing is for a different region.
4. **The store cannot be read.** Nothing is drawn, and one sentence says so with the reason. Never a
   silent empty page.

## Flattening: the pairing already did it, and the overlay threw it away

**A box is drawn per cover, not per node.**

The pairing settles several design nodes onto one page element together. That group is a **cover**,
and every edge carries `coverId` and `coverLevel` — level 0 is the pair the assignment decided, level
1 a node the cover joined onto it. `model/row.ts` even holds its invariants: `holdsAWholeCover`,
`coveredRowSaysHowItJoins`.

**The overlay has never read either column.** `grep cover` over `overlay-nodes-machine.ts` and
`overlay-draw-machine.ts` returns nothing. So it drew one rectangle per node while the engine had
already decided which nodes are one thing, and every "too many boxes" complaint traces to that.

So the rule is not a new heuristic in the browser:

- **One box per cover.** Its rectangle is the element the cover sits on.
- A design node in no cover is its own box, as before.
- The old `collapses` rule — paints nothing and positions nothing — stays as it is, under the cover,
  and is not the mechanism.

**This is also why a collapsed statement lands correctly for free.** A cover means _these design
frames collectively describe this element_, so the padding a wrapper states belongs to that element
by construction rather than by a rule the overlay invents. A `Frame > Frame(padding) > Text` against
a `div(padding) > span` is a cover decision the pairing already made and can explain.

**Do not reimplement any of this in the browser.** If the cover is wrong, that is a finding about the
pairing and it goes back to the engine — where today's work on `coverJoin` and `readCarriable`
already lives. An overlay that re-decides what the engine decided will disagree with every other
answer the tool gives.

**Measure first, as before, and it is still a query:** how many covers are there on `/pricing-02` at
1440, against 112 nodes? That number is how many boxes this part draws. Report it before writing the
drawing.

## The boxes

- **One rectangle per FOM node that survives the flattening above.** FOM only. No DOM, no CSSOM, no
  COM, no SRC.
- **A paired box sits on its partner's live box.** Its position comes from the element it is paired
  with, as that element is right now, so it follows reflow without re-reading anything.
- **A box the page built no partner for is not drawn in this part.** Those need the registration
  vote, they go stale outside the width the pairing was read at, and they are 3 of ~97 here. Out of
  scope. One sentence says how many were left out and why.
- **Every box is the same weight.** One hairline, one colour, no fills, no marks, no labels, no
  badges, no corner dots. Departures are not shown in this part — a box is "the design says
  something is here", nothing more. _(Two hundred boxes at equal weight was a complaint about
  meaning, not about weight: once no box claims to be a finding, equal weight is honest.)_
- **Boxes never overlap their own text.** They are outlines, not fills, and nothing is written
  inside them.

## What a pointer does

- **Nothing.** No hover state, no cursor change, no click handler, no focus ring, no tooltip.
- **The page underneath is completely unaffected.** Every box is `pointer-events: none`. A person can
  use the page exactly as if the boxes were painted on the glass. This is not a mode, a modifier or
  a switch — it is the only behaviour.

## What the window does

- **Scroll**: boxes move with their elements, by exactly the scroll delta, every frame.
- **Resize**: boxes follow their elements to wherever those elements reflow to. No re-read, no
  refetch, no stale band.
- **The page mutating under it** (a route change, content loading): a box whose element is gone is
  not drawn. It does not linger and it does not throw.
- **Zoom and device pixel ratio**: boxes stay on their elements.

## Turning it off

- One control, in the panel, that turns the boxes off and on. Off is remembered for the session.
- When off, nothing whatsoever is drawn and nothing is listening.

## What it says about itself, in one line

Under the control: how many boxes are drawn, and how many design nodes were left out because the
page built no partner for them. Two numbers, one sentence, plurals correct. Nothing else — no
counts of readings, departures, proportions or widths.

## How it is proved, and who by

**Driven with a real pointer, by the person who accepts it**, before it is called done. Not
`user-event`, which dispatches without hit testing. Every state above visited, and specifically:

- a click on a page button **reaches the page** while boxes are drawn
- the page can be scrolled, a form filled, a link followed, with boxes up
- after scroll, every box has moved by the same delta as its element
- after resize to two other widths, every box is still on its element
- the no-pairing, wrong-region and store-unreadable states each render their sentence
- no console error in any state

**A screenshot is not proof, and neither is a count.** The question each proof answers is "can a
person do the thing", not "is the number right".

## The one rule above all

If a behaviour is not in this file, it is not in this part. If this part works and a behaviour is
missing, that is the next file, not a change to this one.
