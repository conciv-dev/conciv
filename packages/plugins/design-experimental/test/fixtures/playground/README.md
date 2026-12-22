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

## Not recorded here

No pictures. The desktop door exports a node at the scale the open document renders it and the measured runs
compared pictures at two different scales, which the document counts a tool defect; nothing in these recordings
carries a picture, so every `pixels` field of a graded run reads `unread` and says so.
