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

## Flattening: a structural question, never a geometric one

**Nothing about which nodes earn a box is decided by a pixel.** Width, height and position say
nothing about whether a node is a statement or scaffolding, and a rule built on them breaks at the
next viewport, the next content and the next design. Two such rules were written here and both were
wrong:

- _box equals its parent's box within a pixel_ — removes 1 of 113
- _box equals its only child's box within a pixel_ — removes 1 of 113, because a Figma wrapper
  states real padding, so its box is almost never its child's

**The cover is not the answer either.** It saves 9 rectangles of 110 and cannot ever do more:
`coverResidue` only fires for what the 1:1 assignment left over, so by construction it never groups a
tree of wrappers onto one element. Any plan assuming the engine "already decided far fewer things
exist" is working from a number that is not there.

### The signals that do say it, all structural

- **A frame with exactly one child is a wrapper.** It holds one thing; the one thing is already
  drawn. Its padding is real data and belongs on what it wraps — the box is what adds nothing.
- **Anything inside a component instance is the component's internals**, not the design's statement
  about this page. Sixteen of the nodes here are `Vector` paths inside icons, each of which paints,
  so no paint-based rule will ever drop them.
- **What a node states** — paints, positions, or nothing. `passes-through` already exists and is
  already read.
- **Whether it carries text.**

### Measured on `/pricing-02`, 113 design nodes

| rule                                      | nodes left |
| ----------------------------------------- | ---------- |
| all                                       | 113        |
| drop frames with exactly one child        | 87         |
| drop anything inside a component instance | 94         |
| **both**                                  | **69**     |

The survivors read as statements rather than scaffolding: `Badge`, `Button CTA`, `$3800`, `/month`,
`Pick the plan that fits your start-up`, the feature text, the card frames.

**Where the rule belongs.** Deciding which design nodes are statements is the pairing's job, beside
the cover, not the browser's. An overlay that decides it alone will disagree with `design_check`'s
own `addressed` field. Until the engine decides it, the overlay reads what the engine does decide and
the count is what it is.

**Never collapsed away:** a node the pairing could not place, and a node that paints something the
page is meant to show.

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
