# A real design and a real page, recorded live

Captured 2026-12-22 from a live run of the design plugin against Figma file `YEMLsU38sLNpNXfJbUQmmj`
node `1:8` ("Pricing / 390") and the `/pricing` route of `apps/examples/shadcn-start`, with the REST
door (`figmaDesktopServer: false`). Nothing here was written, shaped or edited by hand. Every file is
bytes the tools actually read or produced.

This is not yet wired into `CORPUS_PAGES`: the corpus loader reads a different shape on both sides.
What it would take is written in `docs/design-experimental-live-run-2026-12-22.md`.

## What this branch carries

Of the ten files the run recorded, this branch keeps the three the offline replay reads —
`pricing-live-figma-document.json`, `pricing-live-measure-get.json` and
`pricing-live-measure-check.json` — plus the pictures and this README.

`test/utils/live/live-pair.ts` reads the three: the Figma document through `pickFrame` and
`readFomTree`, and either measure reply through the same `browserMeasurer` the plugin uses, so the
offline pair is read by the product's own readers and not by a loader written for the test. Which
reply answers a call is settled by the widths that call asks for, the way the playground pairs are
chosen: `settleTarget` asks for the widths the design frame states, which is 390 here, and
`design_check` asks for `PAGE_WIDTHS`, so the first gets `…-get.json` and the second `…-check.json`.

Nothing reads the pictures. They are what a person opens to check a finding by eye; the sections
below say what each one is and the plugin takes none of them itself.

## The design side

`pricing-live-figma-document.json` — 67,796 bytes, 135 nodes.

The exact `document` column of the `designs` row the run served, copied out of the plugin store with
`sqlite3`, plus the trailing newline `sqlite3` prints. It is a `FigmaNodesDocument`:
`{"nodes": {"1:8": {"document": …}}}`, the Figma REST `/v1/files/:key/nodes` payload, not the
`{"nodes": [...]}` row shape the corpus fixtures use.

The run version-checked this document against live Figma (`api.version`) and the version matched, so
the bytes were served from the store rather than fetched again. Store version `2435563391609972015`.

`design_get` already accepts this shape directly on its `document` input, so the design half of the
pair replays offline today with no new wiring.

## The page side

`pricing-live-measure-get.json` — 1,414,709 bytes
`pricing-live-measure-check.json` — 1,414,462 bytes

The `Measurement` the page sent back over the websocket, captured off the socket with Playwright's
`framesent` and unwrapped from its rpc envelope. No other transformation. The first is the reply to
the `design_get` measure, the second to the `design_check` measure; they differ because the boundary
search starts from a different width, so the intervals are not the same.

Each holds 10 intervals, 64 probes, and per interval 97 DOM rows, 97 CSSOM rows (69 declarations on a
typical row) and 97 stamps. This is the half the store does not keep: `observations` records a node
sighting (parent, box, name, text, fingerprint, width run) and has no column for a tag, a class, the
rendered text, or a single CSS declaration.

## The pictures

`pricing-live-page.png` — 115,024 bytes, 1152 × 877
`pricing-live-design.png` — 75,365 bytes, 390 × 1907
`pricing-live-difference.png` — 37,724 bytes, 390 × 877

The three assets the run kept, copied from the store's `images` directory by digest.

Read the page picture before trusting the difference: it is the live window at 1152px, where the page
renders its three-column desktop layout, while the design is the 390px mobile frame. The pixel pass
compared the shared 390 × 877 region of the two, which means it compared a mobile design against the
left slice of a desktop render. The difference picture is that comparison, not a design deviation.

## The like-for-like comparison

`pricing-live-page-390.png` — 95,504 bytes, 390 × 1935

The page at the design's own width, taken with Playwright at a 390 viewport with the conciv widget
removed from the DOM first so it could not appear in the shot. This is the picture the plugin never
takes, and the one to set beside `pricing-live-design.png`.

`pricing-live-compare-headline.png` — 23,852 bytes
`pricing-live-compare-card.png` — 31,167 bytes

The same y-range cut from the design and from the 390 page and stacked, design on top. The first
shows the typeface difference (Inter against the system font) and the text-colour difference; the
second shows the Starter card's 48px inset against the page's 24px.

## Not recorded here

The raw websocket frames (`frames.ndjson`, 11 MB) stayed in `/tmp/dxlive2-art/` and will not survive a
reboot. The two measure replies above are everything extracted from it that the pair needs.
