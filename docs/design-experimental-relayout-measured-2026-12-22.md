# What a re-layout is worth at a width — 2026-12-22

`docs/design-experimental-what-is-missing-2026-12-22.md` lists prediction 5 — _fixed columns on mobile:
240px features, 248px copy_ — as one line away from firing: `fixesTheAxis` needs
`node.sizing?.[axis.growth] === 'fixed'` and the desktop door sets `sizing: null` on every node. An
earlier lane wired that field through and measured the answer growing from 104 departures to 502,
false from 12 to 41 and unaccounted from 0 to 25, and left the field unread with the reason written
into the answer: with sizing stated, `evaluateFomAtWidth` stops saying "states no sizing", every
interval becomes re-layoutable, and the hints `comparedAt` used to drop are trusted. That reason named
the re-layout's quality as the suspect.

This document measures the re-layout. The headline is that the suspect was wrong on both counts: the
re-layout is **exact** at the width a design was drawn at, and **worthless** at any other width — and
what decides which case you are in is not `sizing` at all, it is `reflow`.

Every number below came from running the package's own readers over its own recordings, on
`fix/a-relayout-is-trusted-at-a-width` from `feat/design-experimental-skeleton` at `63564e1e5f`.

What is landed from it: the cross-axis alignment fix of §1, its case, the identity channel
(`test/it/design-relayout.it.test.ts`) and a narrower refusal on the door. The `reflow` gate and the
childless-hug reading were measured and left out, for the reasons §3 and §5 give.

## 1. At the width it was drawn at, the re-layout is an identity

Taking each of the four playground frames as the door reads it, filling `sizing` from the growth words
the design context already writes (`w-full`, `min-w-full`, `size-full`, `flex-[1_0_0]`, `self-stretch`,
`w-[…]`, `h-[…]`, `size-[…]`, `h-0`), and laying each out at the width it was drawn at:

| frame                       | drawn  | nodes | depart by more than 2px |
| --------------------------- | ------ | ----- | ----------------------- |
| Pricing 02 / Desktop, Light | 1440px | 91    | 0                       |
| Pricing 02 / Mobile, Light  | 375px  | 91    | 0                       |
| Pricing 01 / Desktop, Light | 1440px | 76    | 0                       |
| Pricing 01 / Mobile, Light  | 375px  | 77    | 0                       |

335 nodes, every box back where it was drawn. Reaching that took two defects out of the layout machine
and one fact the door's own output already carries:

- **A hug with no children collapsed to its padding.** The desktop door never descends into an
  instance — all 17 to 20 instances per frame are self-closing in `get_metadata` — so a hug instance
  hugged nothing: `Badge` 67×28 became 24×8 (its `px-12 py-4`) and `Advance Round Buttons` 189×48
  became 24×48, and every column above them lost that height. Reading a childless node's content as
  the extent it was drawn with, rather than as zero, is correct for both cases: an instance whose
  children were not read, and a genuinely empty frame, whose drawn box _is_ its padding.
- **Cross-axis alignment measured against the widest child, not against the parent.** `placeLines`
  took each line's own `crossExtent` as the room to centre in, so a 224px text centred in a 343px
  column sat at the leading edge, 60px off. Landed, with its case in
  `test/unit/fom-at-width.unit.test.ts`.
- **`self-stretch` is Figma's cross-axis fill** and `flex-[1_0_0]` its main-axis fill, so both are read
  against the parent's axis. Without `self-stretch`, a `justify: between` column read as hug has no
  slack to spread and every child above the last sits 48px high.

The same measurement over the five recorded REST designs: `figma-tagged-nodes` (153 nodes),
`figma2-nodes` (104), `figma3-tagged-nodes` (44) and `figma4-tagged-nodes` (546) come back exact;
`figma5-tagged-nodes` moves 120 of 310 nodes. Its first departure is `Logomark`, drawn 20.8px wide,
holding `Ellipse 2` drawn at x=36.97 — a child **positioned absolutely** inside an auto-layout frame,
which the machine lays out in flow. `layoutPositioning` is a fact no door reads into the model. That is
the residue, and it is why `test/it/design-relayout.it.test.ts` asserts the identity only over designs
that arrange every child inside themselves.

## 2. At another width, the re-layout contradicts the designer

The playground's two routes each exist as two frames, a desktop and a mobile, which makes the
designer's own answer at 375px available to check a re-layout against. Laying the desktop frame out at
375px and comparing it to the mobile frame as drawn:

| re-laid out                 | against                    | nodes agreeing within 2px | height               |
| --------------------------- | -------------------------- | ------------------------- | -------------------- |
| Pricing 01 / Desktop, Light | Pricing 01 / Mobile, Light | 0 of 76                   | 668px against 1356px |
| Pricing 02 / Desktop, Light | Pricing 02 / Mobile, Light | 0 of 23 comparable        | 924px against 2044px |

The re-layout keeps three cards side by side at 215px each where the designer stacked them. Nothing is
wrong with the arithmetic: the design states an auto-layout, and an auto-layout squeezed to 375px is
three narrow columns. The design states its responsiveness **somewhere else** — in a second frame —
and a re-layout cannot read a second frame.

## 3. The gate is `reflow`, not `sizing` — measured, and not landed

`designAtIntervals` calls a design re-layoutable when it states an auto-layout anywhere, which is every
real design. That predicate was never load-bearing: `sizing` being null made the re-layout an identity
— nothing hugged, nothing filled, so every node kept its drawn box — and the `states no sizing` reason
put every node into `comparedAt`'s dropped set anyway. Both accidents end the moment the field is read,
which is the 502 departures the earlier lane measured. The predicate that would survive reading it is
`reflow`: the field that says how a design changes with width.

Replacing `statesAutoLayout` with `statesReflow` was built and measured both ways:

- Through the desktop door, which reads `reflow: null`, **it costs nothing**: `pnpm run grade` reads
  real 83/85, wrong node 0/3, false 8/27, ambiguous 7, unaccounted 0, over 98 findings and 27 causes,
  byte for byte the grade without it. The design would say
  `… states no reflow rule anywhere, so the design is evidence at the 1440px it was drawn at and states
  nothing at 600px` instead of silently re-arranging and then dropping the result.
- Through the REST door it **silences 13 findings nobody has judged**. The one recorded live pair
  (`test/it/live-pair.it.test.ts`, a design that states growth and no reflow, read at 10 intervals)
  goes from 246 hints to 233: escape 86→77, fill 27→24, and the only `align` finding in the pair,
  while its 144 unevaluable statements become 9, one per interval. Those 13 are read at widths the
  design was not drawn at, from an arrangement the designer never stated — and no judgement covers
  them either way.

So it is left out. A design that states fills and no reflow is still what Figma itself shows when the
frame is dragged narrower, and silencing a channel on that basis, with nothing scoring the findings it
silences, is a change this lane cannot defend. The gate belongs in the commit that states `sizing`,
where the grade can price it.

## 4. What stating `sizing` reads today, with that gate in

Stating `sizing` on the desktop door — the growth words of §1, with the field left `null` on a node the
design context carries no class for — and grading it:

|             | before | after                    |
| ----------- | ------ | ------------------------ |
| findings    | 98     | 162                      |
| causes      | 27     | 41                       |
| real        | 83     | 83                       |
| wrong node  | 0      | 0                        |
| false       | 8      | **11**                   |
| unaccounted | 0      | **10 causes, 57 places** |

Not 502 findings: the gate holds the flood to the drawn width. Both movements have one cause each,
measured:

- **The three extra `false` are the same three nodes, counted twice.** `2547:18041` and `2547:18051`
  at `/pricing-02@1440` and `2547:18323` at `/pricing-02@375` were already reported and already
  labelled false; each now carries a second escape, on `width`, and a colour label's member that names
  no `property` claims it. The same artifact lifts `ambiguous` from 7 to 11. This is the residue
  `test/fixtures/graded/playground-2026-12-22.json` carries from its member shape, not a new wrong
  finding.
- **51 of the 57 unaccounted places are one bad pair speaking for the first time.** A 16×16 `check`
  instance pairs, at 0.79 confidence by vote, to a 279–302px feature row; stating a fixed 16px width
  then reports "the page lays it out at 302px". The size channel did not invent this pair, it made it
  audible.

**Prediction 5 fires.** At `/pricing-01@375`, design node `2359:140` — `Frame 111`, drawn 248×208,
`sizing {h: fixed, v: hug}` — reports an escape stating `width 248px` against
`279px laid out, clamped by min-width: auto and max-width: none`, verdict `violated`, placed at
`src/routes/pricing-01.tsx:44`. That is the prediction, at the right node, with both numbers the
playground README states. The grade still prints it `missed`: prediction 5's entry names no kind in
`expressedBy`, and `readsNow` can only read a prediction with an empty `evidence`, `wrongNode` and
`expressedBy` as missed. The fixture is off limits to this lane, so the finding is measured here
rather than scored there.

## 5. What was not landed, and what the next lane needs

`sizing` is left unread. The ratchet refuses it — `false` rises and `unaccounted` rises — and neither
movement is the re-layout's fault, so neither is this lane's to resolve. What a lane that states it
needs, in order:

1. `expressedBy: ["size", "escape"]` on prediction 5 and a `property` on the members of the colour
   labels at `2547:18041`, `2547:18051` and `2547:18323`, in
   `test/fixtures/graded/playground-2026-12-22.json` — the fixture work this lane may not do.
2. The childless-hug reading of §1, which no landed code reaches: with `sizing` unread nothing hugs,
   and the REST corpus descends into its instances, so the four recorded REST designs score the same
   with it and without it. It belongs in the commit that states `sizing`, where the playground frames
   can hold it, not before.
3. A pairing that refuses a 16px design node against a 279px page node, which is the same shortlist
   the nearness lanes have been measuring all day.
4. The `reflow` gate of §3, with the 13 REST findings it silences judged first.

The one fact the door carries and still does not state: `get_design_context` writes a growth word for
every node it writes a class list for. The refusal in `src/figma/mcp-fom.ts` stands, with its reason
now narrower than it was — not "the re-layout is five times the findings at a worse grade", but "the
grade's own fixtures cannot yet tell the new findings apart".
