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

## Flattening: which nodes earn a box at all

**This is the hard part and the reason four attempts failed.** It is a question about the design's
graph, not about drawing.

A box means **the design says something is here**. Most nodes in a Figma tree say nothing of their
own: autolayout wrappers, groups, frames that exist to hold one child. Drawing a box for each of
them is the noise — and it is not a styling problem that a lighter colour fixes. Those boxes should
not exist.

What exists today is the weakest possible rule, in `overlay-draw-machine.ts`:

```ts
const collapses = (node) => node.layer === 'fom' && node.states === PASSES_THROUGH
```

A frame collapses only when it paints **nothing** and positions **nothing**. On `/pricing-02` that
removes 15 of 112 and leaves 97 — and a frame that merely states a padding still draws a box
identical to its child's.

**The rule to find, and it must be found by measuring, not by arguing.** Candidates, each to be
counted on the real data before any is chosen:

- a node whose box is the same as its only child's box, within a pixel — the two say one thing
- a node whose box is the same as its parent's box — same
- a chain of nested nodes sharing one box — one box, at the outermost or innermost, argued
- a node that paints nothing and whose children cover its whole area — it is a container of things
  already drawn

**The deliverable is the count, before the code.** For each candidate rule, and for combinations:
how many boxes survive on `/pricing-02` at 1440, out of 112. Then look at the page with each
and say which one a person can read. A rule that leaves 12 boxes and a rule that leaves 70 are
different products, and the number is the decision.

**Collapsing is moving, not deleting.** This is the half that is easy to get wrong and that loses
data silently.

A wrapper that states a padding, a gap, an alignment or a wrap is stating real design data. If its
box goes, **that statement must land on the node that survives** — it is not dropped because the
rectangle was redundant. Two boxes saying one thing is noise; one box saying nothing is a lie.

And the node that survives on the design side is not necessarily paired to the element that carries
the statement on the page side. The design may be `Frame > Frame(padding: 24) > Text` where the page
is `div(padding: 24) > span`: the padding is the div's. So a collapsed statement has to be attached
to **the element that actually carries it**, which the pairing can answer, not to whatever the
collapsed frame happened to be paired with.

Where a collapsed statement cannot be placed on any element, say so rather than dropping it. A
statement the tool cannot attach is a finding about the page, not an inconvenience.

**What must never be collapsed away:** a node the pairing could not place, and a node that paints.
Losing those hides the thing the tool is for.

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
