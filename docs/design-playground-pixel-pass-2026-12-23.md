# What a live run has to do for the graded playground to compare pixels

Read on 2026-12-23 out of the source and the committed recordings. Nothing here was recorded, run or
screenshotted; every number is derived from a file in the repository and the line that reads it is
named beside it.

It sits here, beside `design-playground-measured-2026-12-22.md`, rather than in an inbox report
because it is the procedure for a run that rewrites committed fixtures and moves a line the grade
prints. Whoever takes that run is not this session, the four scales are not guessable from the
fixtures alone, and a judgement the grade is scored against already lives in this folder.

## Why the pixel pass is dark

Every graded page picture is at 1x and every export is at its frame's own scale, so
`atOneScale(pageScale, designScale)` fails on all four pairs, each takes `cutApart`, `compared` is
null, and 98 of 98 findings carry their two sides apart. No graded finding has ever been checked
against a pixel comparison.

## 1. The scale each page picture must be taken at

The scale is not chosen. `src/check/pixels.ts` computes it:

    const designScale = exported.shot.width / input.statedWidth

- `exported.shot.width` is the PNG width of the export the design door answered for
  `{file, node: region.key}` asked at `SHOT_SCALE = 1`. Figma caps an export's long side at 1024.
- `input.statedWidth` is `statedWidth(tree, region)` in `src/tools/design-check.ts`, which is the FOM
  region node's `box.w`, read out of the recorded `get_metadata` through `readMcpShapes`,
  `pickShape` and `readMcpDesign`.

Both halves are in the repository, so the four numbers are measurable rather than guessable. The
export widths are the PNG headers of the four `.export.png`; the stated widths are the `width` of the
`<symbol id="…">` element of each `get_metadata.json`.

| pair               | design node | export PNG | stated `box.w` | `designScale`         |
| ------------------ | ----------- | ---------- | -------------- | --------------------- |
| `/pricing-01@1440` | 2547:18348  | 1024x476   | 1440           | 1024/1440 = 0.711111… |
| `/pricing-01@375`  | 2547:18347  | 284x1024   | 375            | 284/375 = 0.757333…   |
| `/pricing-02@1440` | 2547:18355  | 1024x658   | 1440           | 1024/1440 = 0.711111… |
| `/pricing-02@375`  | 2547:18354  | 188x1024   | 375            | 188/375 = 0.501333…   |

`AT_ONE_SCALE = 0.01`, so the page scale has to land inside ±1%: 0.70400–0.71823 for the two desktop
pairs, 0.74976–0.76498 for `/pricing-01@375`, 0.49632–0.50639 for `/pricing-02@375`.

A second guard follows it, and a run that clears the first and fails this one answers nothing:

    if (!atOneScale(page.width, node.box.w * shownAt)) … sayUnframed(…)

`node` is the DOM node at the `fom-dom` target. The DOM box widths are 1440, 375, 1440 and 375 — the
present 1x recordings are 1440, 375, 1440 and 375 pixels wide and clear this guard at `shownAt = 1`.
So the page picture must come back:

| pair               | width it must have | height that follows from the recorded box |
| ------------------ | ------------------ | ----------------------------------------- |
| `/pricing-01@1440` | 1024               | 640 (900 × 0.711111)                      |
| `/pricing-01@375`  | 284                | 1042 (1376 × 0.757333)                    |
| `/pricing-02@1440` | 1024               | 675 (949 × 0.711111)                      |
| `/pricing-02@375`  | 188                | 1052 (2099 × 0.501333)                    |

Only the width is guarded, and the heights need not match the export. `sharedRegion` in
`src/raster/compare.ts` takes the smaller of each dimension and reports the rest as `outside`, so a
1024x640 page picture against a 1024x476 export compares 1024x476 and counts the remaining 167,936
page pixels outside rather than refusing.

One caution, to be reported and not corrected: Figma caps the long side, so 2547:18347 is 284x1024 of
a frame stating 375x1356 — 0.757333 across and 0.755162 down, a 0.29% disagreement. It is inside the
1% tolerance, and it means the design bitmap is not exactly the frame's aspect ratio.

## 2. The call a live run must make

Two facts from the schemas:

- `packages/protocol/src/page.ts` declares the page plugin's screenshot as
  `dpr: z.number().min(1).max(3).optional()`. All four scales above are below 1, so that door refuses
  every one of them.
- `src/page/shot.ts` declares `ShotInputSchema` as `{key: z.string().min(1), scale:
  z.number().positive().nullable()}` — positive, with no lower bound — and `shotPage` hands it to
  snapdom as `dpr: scale`, which lays out and rasterises at the target size rather than resampling a
  larger bitmap.

So the capture has to go through this plugin's own page operation, `SHOT_OPERATION =
'design-experimental.shot'`, reached by `pageShots(door).read` in `src/shots/page-shots.ts` over
`ctx.rpc(PageDefinition).operate(...)`.

**The operator must not pick the number.** `takeBothPictures` computes `designScale` and passes it as
`shots.read({scale: designScale})`. The call a live run makes is therefore just `design_check` —
`{region: {model: 'fom', key: <node>}, page: {tab, route}}` — with the live layers in place of the
grade's: `pageShotsLayer(ctx)` where `through-tools.ts` puts `Layer.succeed(PageShots)(playgroundShots())`,
and a reached design door for the export. Nothing is asked for at 0.711x by hand; the tool asks for it.

What the run needs around it:

- the browser at the pair's own width. The capture has no viewport control, and the DOM box width the
  second guard is read against is whatever the window gives.
- the design door actually reached. `designScale` is read from the export's own width, so a run whose
  export is unreached answers `{refused: …}` and takes no page picture at all.
- nothing about the widget. `shotPage` already excludes `CONCIV_UI` and `tools.capture.exclude`.

## 3. What each `.shot.json` must then hold

`RecordedShotSchema` in `test/utils/playground/playground-pair.ts` is
`z.strictObject({key: z.string().min(1), scale: z.number().positive()})`. Both fields stay required,
and both are values of the run rather than values computed back from the picture:

- `key` is the DOM node the picture is of: `regionTarget(mapping, region)` in
  `src/tools/design-check.ts`, the `fom-dom` edge whose left is the region.
  `playground-shots.ts` refuses a check asking for any other node, and must keep refusing.
- `scale` is the `scale` field of the `ShotReply` the page answered. `shotPage` sets
  `scale = input.scale ?? devicePixelRatio`, so it equals the `designScale` of §1. Record what the
  run answered, not what the table above says: if they disagree the run is the truth and the table is
  stale.

Neither fact is recoverable from a store, which is why the `.shot.json` exists and duplicates
nothing. `assets.scale` is null for every row of a run, by the `assets_of_an_export` check in
`src/store/store-schema.ts` — `(file is null) = (scale is null)` — and a run asset names no file;
`keepPictures` names a region picture with `picturedNode: null`, so nothing records which node it is
of. `Shot.scale` is required, so a replay that cannot state the scale cannot answer a `PageShot`.

`devicePixelRatio` stays absent. `playgroundShots` returns null for it and the field is nullable: a
recording does not know the ratio of the machine that will replay it, and a nullable field means
unread. Do not write the recorder's own ratio into it.

## 4. What else keys off the recording's scale

The whole settle path was read. Four things touch it; none of them is a change the run needs, and two
are traps worth stating.

1. `shootRecorded` in `test/utils/corpus/design-source.ts` refuses any scale but 1:
   `if (input.scale !== RECORDED_SCALE) return unreached(SCALED)`. Correct as it stands —
   `takeBothPictures` asks the design door at `SHOT_SCALE = 1`, never at `designScale`. **Unchanged.**
2. The same function labels what it serves `scale: RECORDED_SCALE`, and that label is false: 2547:18348
   is a 0.711x picture called 1x. It is harmless only because `pixels.ts` recomputes the scale from the
   width and never reads `Exported.shot.scale`. **A trap. Change nothing; a reader that starts trusting
   that field reads 1x for all four playground exports.**
3. `readScaled` in `src/check/image-levels.ts` refuses two different scales by exact equality, not by
   tolerance: `if (page.scale !== design.scale) return unreadAt(...)`. It holds by construction because
   `comparedLooked` labels both bitmaps `designScale`. Note what that means: on the compared path the
   page bitmap is labelled with the _design's_ scale rather than the scale the page answered. With a
   recording taken at the right scale the two agree in fact as well as in label, which they do not
   today. **No change.** This file belongs to dxmask.
4. `playground-shots.ts` hands back the one scale it holds whatever the check asks for, and with a
   correct `.shot.json` that is the scale the check asks for. **No change needed, but it still never
   compares asked against held**, so a wrongly recorded scale would be served silently instead of
   refused. The guard is one `if` using the same `atOneScale`, which lives in `src/check/pixels.ts` and
   would have to be exported from there — a file this lane must not touch. **Stated, not made.**

Nothing else: `readPairedFrames` takes no scale; `readSideFrames` takes `pageScale` and `designScale`
and is only reached on the cut-apart path, which this run is meant to stop reaching;
`corpusMeasurerLayer` serves the `Measurement`, which is CSS pixels and independent of any raster;
`keepShot` and `readShot` are keyed by scale but only for REST exports, not the recorded door; and
`test/it/graded-playground.it.test.ts` asserts verdicts, counts, hashes and three printed lines, none
of them about pictures.

## 1a. The shared region can be small, and the recording's scale has nothing to do with it

A live run of `/pricing-01@1440` paired the region root 2547:18348 — a frame stating 1440x900 — to the
page node `/S0QHjA/8v_ZBg/tLtXVw/KNAPzA/Xtbw1g#1/HJeVjA/nM9pQA`, and compared a shared region of
124x170 with 466,344 design pixels outside it. The comparison is faithful; what it was given to
compare is not a frame.

**`regionTarget` had no choice to make.** It is

    mapping.edges.find((edge) => edge.kind === 'fom-dom' && edge.left.key === region.key)?.right ?? null

in `src/tools/design-check.ts`. The edges are read back `.orderBy(edges.seq)` in
`src/store/mapping-store.ts`, so `find` returns the earliest-written `fom-dom` edge for that left and
consults none of `state`, `relation`, `confidence`, `margin`, `pinned`, `coverId` or `coverLevel`.
Several edges can share one left: a grade store holds three for 2359:144, seq 9, 10 and 11 —
`matched`/`equivalent`-less `contains` at 0.998 by `vote`, then `tentative`/`contains` at 0.888 and
0.764 by `carried`, all under the cover `fom:2359:144`. It takes the good one there by insertion
order, not by judgement.

So for it to have named a frame-sized counterpart it would have had to prefer `relation =
'equivalent'` over `'contains'`, or `matched` over `tentative`, or the highest confidence, and it does
none of the three. If the live run wrote one `fom-dom` edge for 2547:18348, `regionTarget` had no
alternative at all and the whole defect is in the pairing; if it wrote several, it took the
earliest-written. Either way the fix is upstream, in `settle.ts` and the solver, not here.

**A re-record at the right scale cannot change which node is picked.** The order is fixed: `design_get`
settles the pairing from the FOM tree and the `Measurement`, both of them CSS pixels, and writes the
edges; `design_check` reads them back and `regionTarget` picks; only then does `readPixels` call
`takeBothPictures`, which is the one consumer of `PageShots` in the package. No picture is read before
the edge exists. The `.shot.json` scale decides whether `atOneScale` holds, so it decides whether a
finding is **pictured** as three crops or as two sides apart. It cannot decide **which** node the edge
names. This is a separate finding and the re-record must not be blamed for it.

The replay corroborates that from the other side. In a grade store the `fom-dom` edge for 2547:18347
is `/S0QHjA`, the page root — `tentative`, `equivalent`, confidence 0.989, margin 0.002, by `vote` —
and `/S0QHjA` is the `key` three of the four `.shot.json` carry. The recorded pairing roots the frame
at the page root correctly; the live run's deep leaf is a difference in the measurement, not in the
picture. That 0.002 margin is the mechanism: the root pair is nearly a tie, so a small difference in
what was measured flips it, with no raster involved.

Which sets a boundary on §3: **re-record the pictures only.** A run that also rewrites
`*.measure.json.gz` can move the pairing and therefore the verdicts, and that is a different change
with a different review.

## 5. What would prove it worked

Three checks, cheapest first.

1. **The picture line of `pnpm run grade`.** It reads today:

       findings carrying a picture of the node they are about: 98 of 98, of which 0 carry the three
       crops of a comparison and 98 carry the two sides apart

   It must come back as 98 of 98 with those two numbers swapped — a large N carrying three crops and
   98 − N apart. The counters are `carriesCrops` and `carriesSides` in `test/utils/grade/grade.ts`,
   over `departure.pixels.pictures.pictured`. **dxshow is changing how a finding names where its
   picture lives**, so that discriminant may be spelled differently by the time the run happens: assert
   the printed sentence, not the string `'crops'`.

2. **No verdict moves.** real 83, wrong node 0, false 8, unaccounted 0, and the four per-pair lines
   unchanged. A pixel comparison adds pixel differences; it must not move a hint, a delta or a place.
   If `real` or `false` moves, the comparison is reporting departures no person has judged, and that is
   a finding for a person rather than a ratchet to tighten. The 17 gone findings and the ambiguous
   family of 7 are hint-level and must not move at all.

3. **The number the grade could not print, which it now can.** `Looked.compared` is non-null only on the
   compared path, carrying `{region, outside, scale, differing}` from `comparedLooked`. `printedGrade`
   now carries it through `GradedRun` and `RunGrade` and prints, for each pair that compared:

       compared pixel for pixel, at the one scale the two pictures came back at: 1 of 4 pairs
         /pricing-01@1440 at 0.711x over 124 by 170 pixels: 11187 of 21080 differing, with 0 page
         pixels and 466344 design pixels outside what the two pictures share

   A pair whose `compared` is null contributes no line, and a run where none compared prints no block
   at all, so today's cut-apart output is unchanged. No cut-apart run can produce the block, which is
   what makes it the proof; and the `outside` numbers are what would have shown §1a without a live run.

The channel can fail, which is the point. A recording taken back at 1x fails check 1 — the line
returns to 0 crops and 98 sides — and each finding carries the `sayScales` sentence naming both
scales. A recording whose `.shot.json` scale disagrees with its own PNG width fails the second guard
of §1 instead, carrying the `sayUnframed` sentence. The two failures read differently in the print, so
a wrong run says which way it was wrong.
