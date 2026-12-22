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
fix is to record them again, through the same capture path, with the scale of the export beside each:

| pair              | taken at 1x | at the export's scale | pixels |
| ----------------- | ----------- | --------------------- | ------ |
| `pricing-01-1440` | 1440x900    | 0.711x, 1024x640      | 50.6%  |
| `pricing-01-375`  | 375x1376    | 0.757x, 284x1042      | 57.4%  |
| `pricing-02-1440` | 1440x949    | 0.711x, 1024x675      | 50.6%  |
| `pricing-02-375`  | 375x2099    | 0.501x, 188x1052      | 25.1%  |

Re-recording costs the repository nothing: the four pictures are 536 KB today over 3.97 M pixels, and at the
export scales they cover 1.84 M pixels, so the half of each picture that goes is bytes the repository stops
carrying. The run has to be taken the way these were — the browser at the pair's own width, the design door
reached for the export the scale is read from — and until it is, a graded finding carries its two sides cut apart
rather than a comparison nobody should trust.
