# The four playground pairs, recorded

Captured 2026-12-22 from `apps/examples/design-playground` and Figma file `OeGlUQ32uOTCQS1uxqMzTL`, the four
route and width pairs the playground README's route map names, with the four design exports re-recorded on
2026-12-24 through the Figma REST door for the reason the picture sections below give. Nothing here was written,
shaped or edited by hand: every file is bytes a tool answered with.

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
pictures of the four design nodes, and `pricing-02-1440.shot.png`, `pricing-01-1440.shot.png`,
`pricing-01-375.shot.png` and `pricing-02-375.shot.png` are the pictures the page sent of the region each run
checked. The page half is the bytes of the four runs the measurements above were copied out of, taken in the same
sessions, which is why the boxes of a recorded reading name parts of the picture beside it.

Each page picture carries a `.shot.json` of two facts of its own run: `key`, the page node the picture is of, read
from that run's `fom-dom` edge for the region, and `scale`, the scale the page rasterised it at, which is one in all
four and is the width of the picture over the width of that node's box in the reading. A check that asks for
another node is told which node the recording pictures rather than served a picture of something else.

## The design pictures come through the REST door, and that is why they can be compared

The four `.export.png` were re-recorded on 2026-12-24 through the Figma REST door, the one
`src/figma/figma-api.ts` asks (`GET /v1/images/:file?ids=:node&format=png&scale=1`), and they are 1440x668,
375x1356, 1440x924 and 375x2044: each covers its frame at the width that frame states, so it is at 1x and
`exported.shot.width / statedWidth` is one.

They replace exports taken through the Figma desktop door (`get_screenshot` in `src/figma/mcp-design-source.ts`),
which fits a node to a ceiling of 1024 on its long side whatever scale it is asked for. Those four were 1024x476,
284x1024, 1024x658 and 188x1024, covering their frames at 0.711x, 0.757x, 0.711x and 0.501x against page pictures
taken at 1x. `readPixels` refused them, correctly: pixel n of one was not pixel n of the other, so a graded run
stated no comparison and no difference, and every finding carried the two sides apart with the sentence saying why
there was no third.

A recording cannot be re-rasterised out of that — bringing a 1x picture down to 0.711x resamples pixels drawn at
another size, which measures the resampler and not the page — so the half that had to be re-recorded was the half
whose scale was an artifact of the door it came through. The page half is untouched, byte for byte what it was.

The design side of the pair is therefore read through two doors: the tree from the desktop door's three recorded
calls, the picture from the REST door. Both are bytes Figma answered for the same node of the same file, and a
run's own `shoot` asks for a picture alone, so the tree and the picture are two facts and not one.

## What a graded run compares now

All four pairs compare at 1x, over the region the two pictures share, and 187 of the 263 findings carry the three
crops of a comparison: the page crop, the design crop, and the difference between them.

The 76 that carry none are text: the comparison leaves every text box out of itself, on both sides, because Figma
hints glyphs its own way and the browser the operating system's, so a finding on a text node is read in the type
channel and the pass kept no crop at that node to hand it.

With a comparison the pass also registers each pair, and reads several nodes of these four pages as displaced: the
two crops agree better two pixels up than where each sits, so the finding is reported at the nearest node above it
that did not shift. The whole-picture offset the same measure reads between page and design is 4, 6, 14 and 4
pixels down, so the displacement is in the recording and not in the registration.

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
