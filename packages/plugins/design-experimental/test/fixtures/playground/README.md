# The four playground pairs, recorded

Captured 2026-12-22 from `apps/examples/design-playground` and Figma file `OeGlUQ32uOTCQS1uxqMzTL`, the four
route and width pairs the playground README's route map names. Nothing here was written, shaped or edited by
hand: every file is bytes a tool answered with.

These are what `pnpm run grade` serves to `design_get` and `design_check`, so the grade asks the tools the
way an agent asks them and still reaches neither Figma nor a browser.

## The design side

`2547-18348.get_metadata.json`, `2547-18348.get_variable_defs.json`, `2547-18348.get_design_context.json`, and the
same three for `2547-18347`, `2547-18355` and `2547-18354`.

Each file is the JSON array of text parts one call to the Figma desktop server answered with, for the three calls
`mcpDesignSource` makes per node: `get_metadata`, `get_variable_defs` and `get_design_context`, with the arguments
that door passes (`clientLanguages: typescript`, `clientFrameworks: unknown`, `excludeScreenshot: true`). The
parts are kept apart because the door reads them apart — `get_variable_defs` answers with the variable table and a
notice beside it, and only the first parses as JSON.

`readPlaygroundDesign` reads them back through the product's own readers (`readMcpShapes`, `pickShape`,
`readMcpStyles`, `readMcpDesign`), so the replay reads what the plugin reads and not a loader written for a test.

The REST door caches a whole document in the `designs` table and the desktop door caches nothing, which is why
this half had to be recorded call by call rather than copied out of the store.

## The page side

`pricing-02-1440.measure.json.gz`, `pricing-02-375.measure.json.gz`, `pricing-01-1440.measure.json.gz`,
`pricing-01-375.measure.json.gz`.

The `readings` rows of the four runs the measured lane made (runs 8 to 11 in its store), copied out as the
`Measurement` the page sent: `{measured, unserved, probes}`, gzipped because the four together are 5.3 MB of JSON
and 160 KB compressed. The browser was at the pair's own width in each, so the first interval of each recording is
the live one, with stamps, and the rest are mirrored.

`/pricing-01` holds 14 intervals and 50 probes at both widths; `/pricing-02` holds one interval and 64 probes at
both — the asymmetry the measurement recorded as its first failure, kept here rather than smoothed over.

Each pair carries the tab its recording was taken in, because one route governs two frames and a tab is the page
at one width. A caller that names a pair's tab is served that pair's recording; a caller that names no
playground tab is served the recording covering a width it asked for.

## What replaying them proves

Settling these four pairs reproduces the design and page hashes the live runs wrote (`Izuw0Q`/`x7B-GQ` for
`/pricing-02` at 1440, and so on) and the violated counts the document states: 32, 29, 23 and 31.

## The pictures

`2547-18355.export.png`, `2547-18348.export.png`, `2547-18347.export.png` and `2547-18354.export.png` are the
pictures the design door exported for the four nodes, and `pricing-02-1440.shot.png`, `pricing-01-1440.shot.png`,
`pricing-01-375.shot.png` and `pricing-02-375.shot.png` are the pictures the page sent of the region each run
checked. Both halves are the bytes of the four runs the measurements above were copied out of, taken in the same
sessions, which is why the boxes of a recorded reading name parts of the picture beside it.

Each page picture carries a `.shot.json` of two facts of its own run: `key`, the page node the picture is of, read
from that run's `fom-dom` edge for the region, and `scale`, the scale the page rasterised it at, which is one in all
four and is the width of the picture over the width of that node's box in the reading. A check that asks for
another node is told which node the recording pictures rather than served a picture of something else.

## What the pictures cannot do

They cannot be compared. The design door exports a node with its long side capped at 1024, so the four exports
cover their frames at 0.711x, 0.757x, 0.711x and 0.501x, while every page picture was taken at 1x. Pixel n of one
is not pixel n of the other, so a graded run states no comparison and no difference: it cuts each side at its own
box instead, and every finding carries the two crops and the sentence saying why there is no third.

## What it would take for them to be comparable

The disagreement is in the recording, not in the raster. The page capture takes a scale the whole way down —
`PageShots.read({scale})` in `src/services/page-shots.ts`, carried as `{key, scale}` through
`src/shots/page-shots.ts:41`, validated by `ShotInputSchema` in `src/page/shot.ts:10`, and handed to snapdom as
`dpr: scale` at `src/page/shot.ts:55`. snapdom sizes its canvas by that factor and draws the serialised document
into it, so the browser lays out and rasterises glyphs at the target size through the text renderer: a page asked
for 0.711x is rendered at 0.711x, never shrunk from a bigger bitmap. `src/check/pixels.ts` asks for exactly that,
the design's own scale, which is why a live run compares and answers a difference image.

These four recordings predate that: each was taken at 1x and `playground-shots.ts` hands back the one scale it
holds, whatever scale the check asks for. A recording cannot be re-rasterised — bringing a 1x picture down to
0.711x resamples pixels that were drawn at another size, which measures the resampler and not the page — so the
two sides stand apart at the scales they were taken at:

| pair              | taken at 1x | at the export's scale | pixels |
| ----------------- | ----------- | --------------------- | ------ |
| `pricing-01-1440` | 1440x900    | 0.711x, 1024x640      | 50.6%  |
| `pricing-01-375`  | 375x1376    | 0.757x, 284x1042      | 57.4%  |
| `pricing-02-1440` | 1440x949    | 0.711x, 1024x675      | 50.6%  |
| `pricing-02-375`  | 375x2099    | 0.501x, 188x1052      | 25.1%  |

Until a run is taken the way these were — the browser at the pair's own width, the design door reached for the
export the scale is read from — a graded finding carries its two sides cut apart rather than a comparison nobody
should trust. That the capture honours the scale it is asked for is proved on its own, away from these
recordings, by `test/e2e/shot.e2e.test.ts`: a real browser, a real element, `shotPage` asked for half scale and
answering a PNG at half the element's size. The grade replays; the camera is exercised there.

## These four page pictures duplicate bytes the store already holds

Every run writes its pictures to its store — `assets` and `images`, bytes content-addressed under
`store/images/<digest>.png` — and a grade run writes them too. The four `.shot.png` here are byte for byte the
four `role = 'page'` rows a grade run writes, digest for digest:

| pair              | digest, in this folder and in the store of every grade run         |
| ----------------- | ------------------------------------------------------------------ |
| `pricing-01-1440` | `33f666c4979f20d6fda593b0e1dbf0967a8bc9ac0a5bb956b92d2c088b1d1064` |
| `pricing-01-375`  | `04786c7ab6883c250e85f65222b5188595b1eec97ffa07c6ef91e3cc09bc00f3` |
| `pricing-02-1440` | `6c2148bb05ca4dbd4dd7ee59bb6737c6341012d8e6bf9a652ded44de0cad7c44` |
| `pricing-02-375`  | `b30b168c65561c8d42d1b77559e3419a2f50d44805cab5ba2c38f5ecaf9c5c87` |

So the bytes are a duplicate. The store is still not where the grade can read them from, for four reasons, and
the third and fourth hold even for a store committed into the repository:

- the store a grade run reads is the store it just made. `scripts/grade.ts` calls
  `mkdtempSync(join(tmpdir(), 'design-grade-'))` once per pair, and `through-tools.ts` hands that directory to
  `imageStoreLayer` and to `storeDbLayer`. It is empty at the moment the camera is asked.
- inside a run the store is downstream of the camera, never upstream: `readPixels` calls `takeBothPictures`, and
  `keepPictures` writes the `page` row only after it comes back. A run cannot read its own picture as its input.
- the store does not record the scale a page picture was taken at. `assets.scale` is null for every row of a run,
  by the `assets_of_an_export` check in `src/store/store-schema.ts` — `(file is null) = (scale is null)` — and a
  run asset names no file. No column of `runs` holds it either, and `Shot.scale` is required. Dividing the
  picture's width by the node's box instead would make `readPixels`' own scale guard tautological, and a channel
  that cannot fail is worse than no channel.
- the store does not record which page node a region picture is of. `keepPictures` names it with
  `picturedNode: null`; only the crops of a pair carry a node.

Those last two are the two facts each `.shot.json` holds, and they are the reason it is not a duplicate of
anything. What these eight files stand in for is the engine's page door, `src/shots/page-shots.ts` — a browser
tab with an authorized widget, at the pair's own width — and not a picture any store could hand back.
