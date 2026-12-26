# The slot behind the box

Clicking a box in the design overlay shows the Figma node that box stands for.

Status: **draft**. The questions in "Open" are with the session that ran the crop spike
("Figma node screenshot API design"); nothing here that depends on them is settled.

## Why this is nearly free

The picture mostly exists already. `design_check` writes a `design`-role asset per node —
`assets.picturedNode`, unique on `(run, region, role, picturedNode)` — cropped to that node, with a
digest and a path the store can open. For any node the check has scored, **a click is a read, not a
fetch**, and the 4.7s cold cost of asking Figma never enters a path a person is waiting on.

What the overlay must do is therefore small: name the node, ask for its picture, show it, and say
plainly when there isn't one.

## The invariant this breaks, and how

The overlay's stated rule is that **a pointer does nothing**: every box is `pointer-events-none`, and
that is verified — 0 of 198 sampled points land on the overlay, a click reaches the page's own
handler, a drag still selects page text. Click-to-open cannot be added by deleting that rule; the
page under the overlay is the thing being inspected and it has to stay usable.

So the overlay gains **one explicit state**, and only in that state does a box take a pointer:

- **Watching** (today's behaviour, and the default): boxes are drawn, nothing is clickable, the page
  behaves as if the overlay were not there.
- **Inspecting**: boxes take hover and click. The page beneath does not receive them.

Switching between them is a deliberate act with a visible affordance, never a modifier key a reader
has to know about and never a mode the overlay enters on its own. A reader must be able to tell which
state they are in without clicking anything to find out.

The existing verification stands as the acceptance test for Watching, unchanged: in Watching, a
sampled point never lands on the overlay and a click reaches the page.

## What a click answers

One node's picture, and the facts a reader needs to trust it:

- **the picture** of the design node the box stands for;
- **which node it is** — its name and key, because a box's identity is the question a reader is
  usually asking;
- **where the picture came from** — the run and revision it was taken at, since a stored crop can be
  older than the page on screen;
- **the scale it was taken at**, because a crop registers only where `box * scale` lands on integer
  pixels and a reader comparing it by eye deserves to know.

And when there is no picture, **which of these it is**, never one word for all three:

- the check has not run on this node, so none was ever made;
- one was made and the sweep reclaimed its bytes (`assets.reclaimed` already records this);
- the design door could not produce one, with the reason it gave.

A gap and a doubt are different answers. That rule already cost us a round on `unpaired`.

## File, not URL

#1690 lets an rpc method carry `route: {method: 'GET', path: '/assets/{id}'}` with `output: z.file()`,
consumed either as a call returning a `File` or formatted with `.url(input)`.

**This takes the `File` half and not the route.** The overlay runs inside the widget, holds the bytes
for as long as the panel shows them, and renders them from a blob. A routed URL would add an
engine-owned address, a cache story and a lifetime question for a picture whose only reader is two
components away from the call.

The route half earns its place the moment something **outside** the widget must open the picture — an
agent handed a link, a report that outlives the session, a second tab. None of those is this feature.
When one arrives, the same method gains `route` without changing its callers, which is exactly the
shape #1690 was built for.

## Not in this

- **No new picture is taken to answer a click.** If the store has nothing, the answer says so. Asking
  Figma on a click puts a 4.7s cold cost behind a pointer, and the batch work in #1684 was done to
  keep that cost off interactive paths.
- **The difference image is not this.** `difference`-role assets exist and showing them is the pixel
  overlay, a separate thing.
- **No new colour token, no new edge kind, no change to the pairing.**

## Open, with the spike

1. Is a stored `design`-role crop the right source, or does the spike's result — that a crop of one
   root render equals Figma's own export 100.000% on opaque pixels when `box * scale` is integral —
   mean the overlay should crop from a held render instead?
2. For a node the check has **not** scored, is there a cheap honest source, or is "none was made" the
   whole answer?
3. Clipping by a `clipsContent` ancestor, sibling occlusion and ancestor opacity were unprobed. Do any
   of them make a per-node picture misleading to a person?
