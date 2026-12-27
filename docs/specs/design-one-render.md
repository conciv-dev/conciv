# One render, many crops

## What a probe proved

Cropping a single root render reproduces Figma's own per-node export byte for byte. Measured against
the live REST API on `OeGlUQ32uOTCQS1uxqMzTL`, frame `2547:18355`, comparing opaque pixels at zero
tolerance:

| node                          | exact                     | worst delta |
| ----------------------------- | ------------------------- | ----------- |
| text `2756:9453`              | 100.000%                  | 0           |
| frame `2259:14372`            | 100.000%                  | 0           |
| badge `2682:18698` at scale 2 | 100.000% over 6736 pixels | 0           |

The residue elsewhere is 1px stroke outlines at delta 1 to 2 — on one card, 248 of 287 differing
pixels sit within 2px of a stroked box edge — and 2 pixels in 757,760 reach delta 4. That is below
every tolerance the pixel pass uses.

So a node's picture is not something only Figma can produce. It is a rectangle of a picture we
already have.

## What the product does today

`DesignSource.shoot` takes one `{file, node}` and one scale and returns one `Shot`. Its single caller
is `takeBothPictures` (`check/pixels.ts:527`), once per region. Each call is a `/v1/images` request
for one id. A frame of 113 renderable nodes is 113 round trips.

Three things make that the only option today, and all three are being fixed on
`fix/the-design-door-reads-what-figma-renders`:

- the schema reads `absoluteBoundingBox` and never `absoluteRenderBounds`, so the product does not
  know the box Figma actually renders;
- `boxIn` rounds x, y, w and h, destroying the fraction that decides whether a crop lands on integer
  pixels;
- `/v1/images` is called with one id although it batches 113 in 7.3 seconds.

Until the first two land, a crop cannot be cut correctly, so this spec depends on that branch.

## The shape

`shoot` stops meaning _ask Figma for this node_ and starts meaning _give me this node's pixels_. The
door decides how. Behind it:

1. **Render the frame once**, at a scale chosen for the whole frame, and hold it for the run.
2. **Cut each node from it** at `box × scale`, using the render box, not the bounding box.
3. **Fall back to a node export** only where a crop cannot be cut — and say so, every time, naming
   the node and the reason.

The caller does not change. `takeBothPictures` asks for a node and gets a `Shot`. That is the whole
point of the seam already being there.

### Which box

`absoluteRenderBounds`, which is what Figma exports and is **not** the bounding box: text
`2756:9453` has a `368×96` bounding box and exports `363×94`, the glyph ink; frame `2259:14369` has
`1280×592` and exports `1280×622`, the shadow bleed.

`absoluteRenderBounds` is **null for a node that paints nothing**. A null is a fact and is carried as
one. Nothing silently substitutes the bounding box for it — that substitution is the defect this
spec exists downstream of.

### Which scale

A crop registers only where `box × scale` lands on integer pixels. Badge `2682:18698` starts at
`x = 6291.5`: at scale 1 it is 78.133% exact with worst delta 127; at scale 2, where `6291.5` becomes
`1373`, it is 100.000% exact. Same node, same code.

So the scale is **chosen, not assumed**: the smallest scale within Figma's `0.01`–`4` cap at which
every node the run will cut has an integral `box × scale`. 29 of 113 nodes in one frame carry a
fractional box, so this is the common case, not a corner. Where no scale in the cap clears every
node, the frame renders at the best one and each node that still does not clear it is named, with
what it would have needed.

This also removes an inference that is wrong today. `takeBothPictures` derives
`designScale = exported.shot.width / statedWidth` from the returned picture. Once the extent is the
render box rather than the bounding box, a returned width no longer divides into the stated width to
give the scale. The scale is known because we chose it; it is carried, not recovered.

### What a fallback costs

A crop that cannot be cut is a node export, as today. Each one is a round trip, so the count is a
number worth watching: logged once per run with how many nodes were cut, how many were exported and
why, counted with examples rather than a line per node.

## Why this is worth doing

- **113 round trips become 1.** The batch measurement says 113 ids answer in one 7.3s call, and one
  render is smaller than that again.
- **The pictures become comparable.** Every node's picture comes from one render at one scale, so two
  nodes' crops are in the same space. Today each export is its own rasterisation.
- **A missing export stops being a blind spot.** A node that Figma refuses to export individually is
  still inside the frame render.

## What this does not do

- It does not change what the product does with the pictures: the pixel pass, the difference images
  and the tolerances are untouched.
- It does not change the `DesignSource` interface. A source that is not Figma still answers `shoot`
  however it likes; the playground's own source already renders from the document.
- It does not touch the overlay or the pairing.

## Unmeasured, and therefore unclaimed

The probe found nothing to measure for three cases, and this spec assumes nothing about them:

- a visible child clipped by a `clipsContent` ancestor;
- a node occluded by an overlapping sibling;
- ancestor opacity.

A crop takes what the render shows, which for all three is _what a viewer sees_, while a node export
takes the node alone. Where they differ, the crop is the honest picture of the design and the export
is not — but that is an argument, not a measurement, and it stays an open question until a frame that
exercises one of them is measured.

## Order

1. `fix/the-design-door-reads-what-figma-renders` lands: render bounds read, fraction kept, call
   batched. Without it a crop cannot be cut correctly.
2. The scale chooser, which is a pure machine: given the boxes a run will cut and the `0.01`–`4` cap,
   it answers a scale and names every node that scale does not clear.
3. The door renders once and cuts, with the fallback and its count.
