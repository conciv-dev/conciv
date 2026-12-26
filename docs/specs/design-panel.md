# The design overlay

Rewritten 2026-12-26, after a day of building the wrong thing twice.

## What it is

**A live window onto the agent's work, with a way to poke it when it is wrong.**

Not a report. Not a findings list. Not a layers tree. An agent is running the design tools against a
page — pairing design nodes to elements, reading widths, comparing pixels — and a person is watching
it happen on the page itself, in real time, and correcting it.

That is the whole idea, and everything below follows from it.

## Why the first two attempts failed

The first was an **object browser**: a tree of every node in all five models, 202 boxes drawn over
the page at equal weight. The maintainer used it and said _"the worst UI I have seen ever"_,
_"unusable in every way"_, _"so many red triangles means nothing"_.

The second was a **linter**: a list of departures, each a sentence with a source line, nothing drawn
until you pick one. Mocked five ways, rejected before it was built — _"not sure what we are
building"_.

Both were wrong the same way: they present a **finished answer to a reader**. The thing wanted is a
**live surface over work in progress**, where the person and the agent are both looking at the same
page at the same time.

## The four things it does

**1. Draw the FOM boxes on the site.** The design's nodes, where the pairing says they land. This is
the point of the tool and it is the default view — not a mode behind a switch. The first attempt was
not wrong to draw them; it was wrong that they carried nothing and did nothing.

**2. Hovering a box tells you about that node.** The way Figma's own inspector does: name, size,
position, what it is paired to, how confident the pairing is, what painted it, what component made
it. Simple facts, immediately, without clicking.

**3. Overlay the pixel difference.** The design's own render against the page's, composited so a
person can see where they diverge rather than read that they do.

Nobody needs to build a differ: `src/raster/compare.ts`, `pixelmatch` and `@zumer/snapdom` are
already dependencies, `design_check` already answers `pageDigest`, `designDigest` and
`differenceDigest` per node, and `design_query from: 'assets'` serves the bytes with a file path.
The work is drawing what is already computed.

**4. Say "this is wrong", and the agent hears it.** Clicking a node and marking it tells the agent to
re-check that pairing, or that design node, or that reading. The person is the corrective signal in
the loop, not the audience for its output.

## What this changes about everything already built

- **Boxes are the default, not a toggle.** They are what the tool is for.
- **The overlay must keep up with the agent, through live queries.** The pairing is written while
  the person watches, so the drawing follows the store as it changes rather than a snapshot taken
  when the panel opened. Use TanStack DB: `packages/plugins/insights` already drives its UI from
  `@tanstack/db`, `@tanstack/query-db-collection` and `@tanstack/solid-db`, so this is an established
  pattern in a sibling plugin rather than a new one.
- **A finding is an annotation on a node, not a row in a list.** Departures belong on the box they
  are about.
- **The panel beside the page is secondary.** Most of the surface is the page itself. Whatever panel
  exists holds what will not fit on a box.
- **There is a channel back.** The plugin's tools are reachable from the browser half; marking a node
  wrong is a call, not a note to self.

## Rules it still answers to

These came from the failures and survive the rewrite:

- **A hover never re-lays out what you are hovering.** The first attempt opened a tree under the
  cursor and the row slid away.
- **Nothing a reader sees is a stringified object**, and no internal vocabulary — `unsought`,
  `untargeted` — reaches them.
- **Default to quiet.** 202 boxes at equal weight says nothing. A node with a violated reading must
  be distinguishable from one the tool merely looked at, and a box a reader is pointing at from one
  they are not.
- **A row fits its line**, measured, both themes.
- **Plurals agree.**
- **A fill cannot mark a row carrying muted text** — the token set has nothing that is both visible
  and safe. Use a mark or the accent. Measured in
  `docs/design-contrast-on-a-translucent-fill-2026-12-26.md`.

## How it is proved

**With a pointer, by whoever accepts it.** `user-event` dispatches without hit testing and cannot see
a feedback loop or an element replaced between pointerdown and pointerup — the two defects that
mattered most. Playwright `page.mouse`, and then a person actually using it.

The first attempt was accepted from a lane's static screenshots by an orchestrator who had never put
a mouse on it. That is how all of this happened.
