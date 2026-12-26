# The slot behind the box

Clicking a box in the design overlay shows the Figma node that box stands for.

Measurements here are from the crop spike; the durable record is conciv-dev/conciv-growth#296.

## It costs no Figma call per node, and already does not

The obvious reading of "show each node's picture" is one export per node, and on a frame of 113
renderable nodes that is 113 renders of somebody's quota to show one picture. It is also not what
this product does.

`design_check` calls `shoot` with **`region.key`** — the whole frame, once (`check/pixels.ts:565`) —
and `cutApart` cuts every node's picture out of that one raster locally (`:842`, `region()` in
`raster/raster.ts`, a memcpy). The `design`-role assets already in the store, one per node under
`assets.picturedNode`, were made that way and cost **zero extra calls**.

So a click reads bytes that exist. Where it must make them, it cuts them from a render the run
already holds.

### One render, at most, and today it is N

**The rule: a design read renders at most one picture from Figma, ever. Everything else is a crop.**

That is not what happens. `shoot` is called with `node: input.region.key` — whatever region the
caller named — so each region checked in a file renders that file again. Measured in the live store:
**110 runs produced 5 renders, and five of them are one file**, `YEMLsU38sLNpNXfJbUQmmj` at nodes
`1:8`, `1:9`, `1:14`, `1:15` and `1:22`. By the spike's own result those five were one render and
four crops.

So the count today is N, where N is how many regions anyone looked at. It should be 1, and a second
call should only ever mean the design itself changed. A region is a crop like any other node; it is
not a reason to call Figma.

Fixing that is `design-one-render.md`, not this spec — but this spec is pointless without it, and the
numbers above are the argument for doing it.

The crop is not an approximation of the export. Measured on `OeGlUQ32uOTCQS1uxqMzTL` frame
`2547:18355`, opaque pixels at zero tolerance, crop against Figma's own per-node export:

| node               | pixels  | exact        | worst delta            |
| ------------------ | ------- | ------------ | ---------------------- |
| text `2756:9453`   | 6,868   | **100.000%** | 0                      |
| frame `2259:14372` | 2,565   | **100.000%** | 0                      |
| badge at scale 2   | 6,736   | **100.000%** | 0                      |
| card `2259:14371`  | 216,292 | 99.867%      | 2                      |
| row `2259:14369`   | 657,524 | 99.577%      | 16 (2 px at 4 or more) |

Exact iff `box.x`, `box.y`, `box.w` and `box.h` times the scale are all integers. The residue in the
two imperfect rows is 1px strokes, not registration: 248 of 287 residual pixels on the card sit
within 2px of a stroked edge.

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

**This takes the `File` half and not the route**, for a harder reason than convenience: `.url()`
returns a **bare address behind the engine's login gate**, and #1690's own integration test asserts
it — `expect((await fetch(url)).status).toBe(401)`. Using it in an `<img src>` means appending the
engine auth token to the URL, where it then lives in the DOM, in history and in a referrer. The
`File` half sidesteps that entirely. (`.url()` is async as of that branch's third commit.)

The bytes render from a blob, and **the blob URL is revoked when the overlay stops showing it** —
`createObjectURL` holds its blob until revoked, and this repo has just spent a week on retention.

The route half earns its place the moment something **outside** the widget must open the picture — an
agent handed a link, a report that outlives the session, a second tab. None of those is this feature.
When one arrives, the same method gains `route` without changing its callers, which is exactly the
shape #1690 was built for.

## A crop and an export are different pictures

The decision this spec exists to make, and it is not about cost.

They disagree wherever the node is not alone:

|                                              | a crop of the frame  | a per-node export |
| -------------------------------------------- | -------------------- | ----------------- |
| a child clipped by a `clipsContent` ancestor | shows it clipped     | shows it whole    |
| a sibling painted over it                    | includes the sibling | excludes it       |
| ancestor opacity, blend or mask              | baked in             | absent            |

**The crop is the answer, deliberately.** What a reader asks by clicking a box on a page is _what
does the design look like there_, and the crop is exactly that. An export of the node alone shows
paint the design never shows at that place.

This is argued, not measured: the frame the spike ran on has no visible node overflowing a clipping
parent, so there was nothing to measure. If a frame turns up where the two disagree visibly, this is
the paragraph to revisit.

Two consequences the answer must not get wrong:

- **Some nodes can never be cropped exactly, and the crop is still the answer for them.** A crop is
  exact iff the box times the scale lands on integers, and Figma caps scale at 4. Counted over all
  113 renderable nodes of that frame: **95 clean at scale 1, 97 at scale 2, 95 at 3, 97 at 4 — and 16
  clean at no legal scale at all**, vector glyphs on thirds (`w=10.666666984558105`), which never
  land on integers under any scale from 1 to 4. A slightly soft icon is still the right picture of
  that slot. Nobody should read "exact iff integral" as a promise the product keeps for every node.
- **The scale is settled when the frame is rendered, not when someone clicks.** `shoot` takes
  `SHOT_SCALE`, a module constant, currently `1` (`check/pixels.ts:54`). A click cannot choose a
  scale — the raster was made long before, and changing it means a new Figma call, which this spec
  forbids on a pointer. So the requirement sits upstream: **the scale a run renders at is chosen to
  clear as many boxes as it can.** Scale 2 buys two more nodes than scale 1 and costs four times the
  pixels. That is a decision, and a constant is not making it.

## Not in this

- **No new picture is taken to answer a click.** If the store has nothing, the answer says so. Asking
  Figma on a click puts seconds behind a pointer — 4.3s cold for a 5-id call, 7.3s for 113, both
  measured by the spike — and the batching in #1684 exists to keep that off interactive paths.
- **The difference image is not this.** `difference`-role assets exist and showing them is the pixel
  overlay, a separate thing.
- **No new colour token, no new edge kind, no change to the pairing.**

## Open

1. **Decode cost is unmeasured.** Cropping a decoded raster is microseconds; cropping from held PNG
   bytes adds a decode, and nobody has timed a decode of a 1440x924 PNG. If the click path ever
   decodes, measure it rather than assume.
2. **A node in a frame nothing has rendered.** This spec's answer is that the click says there is no
   picture rather than making a person wait seconds on a pointer. Worth revisiting once it is in
   front of someone.
