# The testimonials are built from their design

Fifth acceptance run of the design-pairing instrument, and the first since the repairs of #1800,
#1810, #1813, #1814, #1815, #1816, #1817, #1818, #1819 and #1820. The page is `/testimonials` in
`apps/examples/design-playground`, built from Figma `OeGlUQ32uOTCQS1uxqMzTL`, frames `2652:2638`
(Device=Desktop, Mode=Light) and `2652:2637` (Device=Mobile, Mode=Light), both passed to
`external_design_get` in one array.

Measured against `origin/main` at **278ddf43b7** ("an answer says what it measured", #1820), which the
branch was rebased onto before anything else was done. Every number below was read off a live call
against `http://localhost:3023/testimonials`, in a headless page at 1440x1000 and a second
authorised page at 375x900.

## Instrument or page?

**11 of 21 findings are still the instrument talking about itself. 10 are about the page or the
design.** So the answer is not "mostly instrument" any more, and it is not a clean bill either.

The number that changed is not the ratio — the FAQ run was 13 of 21, this one is 11 of 21, which is
the same run with a little less noise. What changed is what the instrument _did_. The FAQ run
produced **one** true departure in its whole life and ended with zero hints at the only width it
could see. This run produced **four** departures over five checks: three were real page faults I had
not noticed and closed, and the fourth is a design fault I am declining to close. It weighed 95
hints across two evidential intervals, scored 39 readings, and placed a departure at
`src/routes/testimonials.tsx:120:15`.

The instrument is now an instrument. What is left wrong with it is mostly bookkeeping: fields that
are documented and absent, reasons that are null where a sibling column has the answer, and one
verdict that fires on a reading whose own pixels say it cannot see anything.

|                                                | FAQ run (#1812)  | this run                |
| ---------------------------------------------- | ---------------- | ----------------------- |
| findings, instrument / page                    | 13 / 8           | 11 / 10                 |
| departures over the run                        | 1                | 4                       |
| hints at an evidential width                   | 0                | 40 + 40                 |
| evidential intervals                           | 1 (desktop only) | 2 (both frames)         |
| widths measured below 641                      | 0                | 375 and 360, every call |
| widths or heights written to close a departure | 0                | 0                       |

## Verdict, GOSPA and intervals at both widths

Final `external_design_check`, one region each, `limit: 60`:

```
2652:2638  Device=Desktop, Mode=Light   verdict "broken"
  pairing  {read: "stored", revision: "296"}
  quality  {score: 0.9014587608256921, distance: 6.208098067981394, nodes: 63,
            seated: 54, kept: 54, localisation: 1.7080980679813942,
            missed: 9, invented: 0, fit: 0.9683685542966408, decided: 0.7041881435706172}
  departures 1   readings 35 (1 violated, 20 advisory, 14 honoured)
  unpaired 9   unexplained 20   unsent []
  measured [1440,360,408,504,577,621,703,808,936]
  unserved [1041,1069,1138,1229,1277,1315,1346,1758]

2652:2637  Device=Mobile, Mode=Light    verdict "unsettled"
  pairing  {read: "stored", revision: "297"}
  quality  {score: 0.9363908330876988, distance: 3.75294084782577, nodes: 59,
            seated: 53, kept: 53, localisation: 0.7529408478257702,
            missed: 6, invented: 0, fit: 0.9857935689089476, decided: 0.7657036088286344}
  departures 0   readings 39 (23 advisory, 16 honoured)
  unpaired 6   unexplained 1   unsent []
  measured [375,360,504,577,621,703,808,936]
  unserved [1041,1069,1138,1229,1277,1315,1346,1474,1758]
```

`intervals` is a field of `external_design_get`, not of `external_design_check`; the final `get` with
`limit: 40` answers:

```
2652:2638  governs 1440-end   width 1440  span 1354-1595  hints 40  unevaluable 0
           {flow: 20, painted-by: 11, escape: 6, fill: 1, reach: 1, gap: 1}
2652:2637  governs 375-1439   width 375   span 361-456    hints 40  unevaluable 0
           {flow: 20, escape: 10, painted-by: 5, bleed: 2, gap: 1, fill: 1, growth: 1}
2652:2637  governs 375-1439   width 504   span 457-551    hints 0   unevaluable 1
2652:2637  governs 375-1439   width 577   span 552-602    hints 0   unevaluable 1
2652:2637  governs 375-1439   width 621   span 603-639    hints 0   unevaluable 1
2652:2637  governs 375-1439   width 703   span 640-767    hints 0   unevaluable 1
unsent: [{field: "intervals.hints", held: 80, left: 15, reach: "limit"}, ...]
accounted: {on-page: 38, unmatched: 2}   unpaired 9
```

**What the GOSPA score says.** It is new, so this is the first acceptance run that has one. It is not
a count and nothing is gated on it; it is the distance between the pairing the solve took and the
one it would have taken with perfect evidence, read as a number between 0 and 1. Three things made
it worth having:

1. **It tracked every edit, monotonically, in the right direction.** Desktop 0.7073 (first built
   page) → 0.7085 → 0.7618 → 0.7781 → **0.9015**. Mobile 0.6755 → 0.8247 → **0.9364**. No edit I
   made moved it the wrong way, and no edit that closed a departure failed to move it.
2. **It saw a fault the verdict did not.** At revision 292 the desktop region answered
   `verdict: "unsettled"` with **zero departures** and a score of 0.7781 against the mobile region's
   0.9364 on the same page. The gap between the two was the whole of what was wrong with the
   desktop pairing — a container seated on one of its own grandchildren (I9). Nothing else in the
   answer put a number on it.
3. **`invented: 0` on every check of both regions, at every revision.** The pairing never made a
   seat up. `missed` is where all the distance is, which is the honest failure mode and the one a
   count of matched pairs cannot tell from the other.

Its two components are read separately and both earn their place: `fit` (0.968 / 0.986) is how well
the seats it took are evidenced, `decided` (0.704 / 0.766) how willing it was to take one. The
desktop region's lower `decided` is the nine logo-vector nodes it refused rather than guessed at.

## What was built

`/testimonials` renders the section as a header, one testimonial and a logo strip. The testimonial
swaps in place through `useState` — the two arrows the design draws move an index, there is no
scroll container and no second slide in the DOM. That is both the smaller build and the one the
design's own layout asks for; see P3.

**No width and no height is written anywhere in the file.** The two places the design fixes a
dimension are expressed as relationships instead:

- the quote block and the photo, desktop 760 and 369 of 1152, are `lg:basis-2/3` and `lg:basis-1/3`;
- the photo's box is `aspect-[343/310] lg:aspect-square`, a ratio and not a length.

Three parts take their size from type rather than from a number, which is the root `AGENTS.md` rule
that an icon is as big as its text:

- the arrow buttons are `aspect-square` with `px-3 lg:px-4` around a 16px icon, which comes to
  exactly the 40 and 48 the design states without either being written;
- the quotation mark is `h-[1em] w-auto` inside `text-3xl lg:text-4xl`, which is 30px and 36px, the
  two heights the design states, because they are two steps of the project's own type scale;
- the logos are `h-[2em] w-auto` in a `text-base` row, which is the 32 the design states.

Measured against the frames, after the four page fixes below:

|            | design @1440                     | page @1440               | design @375     | page @375       |
| ---------- | -------------------------------- | ------------------------ | --------------- | --------------- |
| section    | 1440x857                         | 1440x867                 | 375x1055        | 375x1059        |
| badge      | 102x28 @144,80                   | 103x30 @144,80           | 102x28 @16,48   | 103x30 @16,48   |
| heading    | 332x48 @144,120                  | 331x48 @144,122          | 159x32 @16,88   | 158x32 @16,90   |
| quote mark | 52x36 @144,257.5                 | 52x36 @144,263           | 44x30 @16,~156  | 43x30 @16,158   |
| quote      | 620x200 @236,253.5               | 612x200 @236,259         | 343x150 @16,213 | 343x150 @16,216 |
| name       | 113x24 @236,501.5                | 112x24 @236,507          | 113x24 @16,395  | 112x24 @16,398  |
| photo      | 369x369 @928,216                 | 376x376 @920,218         | 343x310 @16,465 | 343x310 @16,468 |
| logo strip | 1152x64 @144,713                 | 1152x64 @144,723         | —               | —               |
| logo x     | 184, 405.8, 640.5, 864.3, 1102.4 | 184, 406, 640, 864, 1102 | —               | —               |

Every 2px on a bordered box is the same 2px the FAQ run reported: Figma draws a 1px stroke inside
the box, CSS `border` with `border-box` adds it. The 8px on the quote and the 7px on the photo are
the `2fr`/`1fr` share against the design's 760/369; see P8. Nothing else is more than 3px out.

The carousel was driven, not assumed: Next, Next, Prev, Prev, Prev from the first quote gave
`Walter Dutcher → Mira Olsen → Tomás Beckett → Mira Olsen → … → Tomás Beckett`, so it advances,
reverses and wraps.

## Instrument — 11

**I1. Variables are unreadable with the token in use, and the documented fix costs six Figma calls.**
`unread`, on every call of the run, in full:

> "… this read carried no variables table to spell them with, because it answered the design at
> OeGlUQ32uOTCQS1uxqMzTL/2652:2638: Figma answered 403: Invalid scope(s): … This endpoint requires
> the file_variables:read scope could not be reached, so all 38 of the variables the 46 binding
> nodes of this design state are unnamed here and the design is read as binding nothing at all"

`instead` names `get_metadata`, `get_design_context` and `get_variable_defs` per frame — six Figma
MCP calls for two frames. Unchanged from the FAQ run (its I13). Worked around by not needing them:
`external_design_query from: 'stated'` named every colour on this page against the project's own
tokens with its ΔE prose, and no token was invented.

**I2. Widths are dropped because the answer will not fit in one reply.** The first `get` against the
built page:

```
"unserved":[{"width":657,"instead":375,"reason":"the reading at this width did not fit in what one
page reply may carry, so the page never sent it"}, … 24 of them]
```

Later calls carry 8 to 11 of these. The two evidential widths are always served, so this is far less
serious than the FAQ run's I3 (which floored at 641 and never read the mobile frame at all), but a
band of widths is still ungoverned for a reason that is about transport and not about the page.

**I3. `unanswered` fires on frames that answered.** The final `get`:

```
"unanswered":[{"design":{"node":"2652:2638"},"governs":{"from":1440,"to":null},
  "reason":"the page was not measured at every width this call asked for, so the pairing was read
  back over fewer readings than it asked for, and the widths are in unserved"}, {…"2652:2637"…}]
```

`SKILL.md` says `unanswered` names "which design frame's pairing never answered". Both frames
answered: 40 hints each, zero `unevaluable` at their own widths. The field reports I2 under a name
that says something stronger and false.

**I4. `unsettled` with nothing unsettled, and nothing named.** Both regions end `unsettled`; the
mobile one ends it with zero departures, 53 of 59 nodes seated, `invented: 0` and an empty
`unexplained` but for the photo. `SKILL.md`: "`unsettled` (something unrendered, or a pair still
tentative)". No field of the answer names an unrendered node or a tentative pair. This is the FAQ
run's I1, surviving — softened only because `unpaired` now gives a reader somewhere to look.

**I5. `departure.suspect` is documented and is not there.** `SKILL.md` says of a `disputed` region
"read each one's `departure.suspect` for the side the check suspects", and defines `broken` as
"something stated is violated and at least one of those departures is one the page is the suspect
side of". The one departure of this run, in full:

```json
{
  "kind": "gap",
  "target": {"model": "dom", "key": "/S0QHjA/cr0aNg/dcwj_A/m7_z7g/cXMPLQ/0laO0g/DIHwbw"},
  "design": {"model": "fom", "key": "2560:871"},
  "amount": {"token": "--spacing", "as": "calc(var(--spacing) * 30)"},
  "axis": "row"
}
```

There is no `suspect`, so nothing in the answer establishes why the region is `broken` rather than
`disputed` — which here is the whole question, because the page is right and the design is wrong
(P5). Not worked around: there is no field to read.

**I6. A departure the check's own pixels say it cannot see.** The same gap reading carries:

```json
"weighs":{"weighed":"pixels","pairs":1,"pixels":51120,"differing":178}
"pixels":{"saw":"undistinguished","reason":"the comparison weighed 51120 pixels of this pair and 178
 of them differ, and no difference it reports names this node: what it found here was not dense
 enough against the difference across the whole region it compared to be told from chance, so this
 reading neither reports a difference here nor rules one out"}
```

A reading that says in so many words that it distinguishes nothing is still a departure and still
sets `verdict: "broken"`, while a `growth` or a `reach` that says the same thing in `discriminates`
is answered `advisory` and is no departure. The two ought to agree.

**I7. An orphan edge still carries a null `reason` — but now carries `refusedWhy`.** All 15 orphan
rows of the mobile pairing at revision 291:

```json
{"kind":"fom-dom","leftKey":"2609:872","rightKey":null,"reason":null,"reasonDetail":null,
 "refusedTests":null,"refusedWhy":"unjoined"}
{"kind":"fom-dom","leftKey":"2609:919","rightKey":null,"reason":null,"refusedTests":["margin"],
 "refusedConfidence":0.9782219288433344,"refusedMargin":0.028237478555526607,"refusedWhy":"crowded"}
```

The FAQ run's I9 said the columns that would say why "exist and are all null". `refusedWhy` now
answers on every row and `refusedConfidence`/`refusedMargin` on the refused one. `reason` and
`reasonDetail` are still null on all 15. Half repaired.

**I8. `unjoined` is the wrong word for a node that cast eight ballots.** 2609:872 is the mobile Badge
instance, reported `refusedWhy: "unjoined"`. `from: 'ballots'` at the same revision holds eight rows
for it; its best was

```json
{
  "leftKey": "2609:872",
  "candidateKey": "/S0QHjA/cr0aNg/dcwj_A/48xKIQ/SDIs3A/POgREQ",
  "score": 1.6493,
  "chosen": false,
  "terms": {"structure": 0.5, "geometry": 0.559, "family": 0.233, "extent": 0.358}
}
```

and that candidate went to 2609:871 at 3.2474. It lost an assignment; it was never unjoined. (The
loss itself is right: the design has a Badge frame and a Badge text child where shadcn's `Badge`
renders one `<span>`, so one of the two must orphan, and the text child won it at 5.77.)

**I9. A 1152x64 container seated on one of its own 135x32 grandchildren.** At revisions 292 to 295
the desktop pairing put design node 2560:871 — "Frame 24", the logo row — on `…/mnqjfA#2`, the
second logo `<svg>`. The check's own `unexplained` named it and refused to carry it elsewhere:

```json
{"design":{"key":"2560:871"},"target":{"key":"…/mnqjfA#2"},"box":{"w":135,"h":32},
 "pixels":4455,"differing":884,
 "registered":{"put":"unlike","dx":-11,"dy":-16,"agreeing":0.6359,"apart":0.3394,
  "reason":"… the better offset is not one drawing pictured in two places and nothing here says this
  node merely moved: what it draws is not what the design states …"},
 "says":"honoured","why":"this node differs although every statement the vocabulary makes about it
  was honoured … it is evidence that these channels are blind at this node"}
```

Four logo frames could not pair while it stood. It came unstuck on a page edit that had nothing to
do with it (removing `lg:gap-30`, P5): seated 39 → 54, missed 24 → 9, GOSPA 0.7781 → 0.9015. So the
mis-seat was reported, correctly and in detail, and nothing in the answer said how to clear it.

**I10. `from: 'drawn'` proposes components by layer name.** Three of its nine rows:

```json
{
  "key": "2560:679",
  "name": "Frame",
  "draws": "vector",
  "local": {
    "names": "export",
    "matched": "name",
    "name": "Frame",
    "tier": "kit",
    "pkg": "lucide-react",
    "importLine": "import {Frame} from 'lucide-react'"
  }
}
```

2560:679 is the quotation mark. 2560:875 and 2560:893 are two wordmarks. All three are Figma layers
called "Frame", and all three are offered lucide's picture-frame icon, at `matched: "name"`, with no
other signal weighed. The same call's `local` on the five logos is genuinely useful — it found
`Logo55`, `LogoSpiral`, `Logo51` and `Logo8` already in `src/routes/contact.tsx` (P7) — so the
mechanism works and the name-only match has no floor under it.

**I11. `measured` is not reproducible on an unchanged page.** The final desktop check answers
`measured: [1440,360,408,504,577,621,703,808,936]`; the `get` seconds later, same page, no edit,
answers `[375,1440,360,504,577,621,703]`. The two evidential widths are in both. Every other width
is drawn afresh, so no count read off `measured` or `unserved` is a number two calls agree on, and
the FAQ run's habit of quoting them as constants was wrong.

## Page or design — 10

**P1. Two design frames collapsed into one element (page fault, found by the instrument).** The first
check of the built page, its only departure:

```json
{"kind":"flow","target":{"key":"/S0QHjA/cr0aNg/dcwj_A/48xKIQ"},"design":{"key":"2560:633"},
 "axis":"column","wrap":"none","align":"center","justify":"center"}   observed "row"
```

with a corroborating `pad` advisory on 2560:663 reading `observed: "64px"` where the design states
zero. I had merged the desktop header's column wrapper (which carries the 64px inset) and the row
inside it into one `div`. Closed by restoring the wrapper and moving `lg:px-16` onto it; both
readings went to `honoured` and the departure count went to zero. This is the instrument doing its
job on a thing I would not have found by looking.

**P2. Tracking written at every width where the design states it at one (page fault, found by the
instrument).** Mobile check:

```json
{
  "kind": "type",
  "target": {"key": "…/ePpaUQ/WR4PdQ"},
  "design": {"key": "2609:887"},
  "tracking": {"binds": {"rung": "style", "name": "xl/regular"}}
}
```

The design states letter-spacing 0 on the quote at 375 and -1 at 1440; I had written
`-tracking-[1px]` with no breakpoint. Closed with `lg:-tracking-[1px]`. Precise, and invisible to
the eye at that size.

**P3. A carousel the design does not state (page fault, found by the instrument).** Mobile check,
second departure:

```json
{
  "kind": "flow",
  "target": {"key": "/S0QHjA/cr0aNg/dcwj_A/m7_z7g/5EzOfQ/vanIRw"},
  "design": {"key": "2609:879"},
  "axis": "column",
  "wrap": "none",
  "align": "start",
  "justify": "start"
}
```

I had built the three testimonials as a `snap-x` scroll track, which is a row at every width; the
design's container is a row at 1440 and a **column** at 375. Closed by making the testimonial swap
in place with `useState` and keeping one `<article>` in the DOM, which is fewer lines, removes the
scroll plumbing and the `[scrollbar-width:none]`, and matches the design at both widths. The design
told me the shape of the component and I had guessed wrong.

**P4. A Figma gap under space-between is not a CSS gap (page fault, found by hand).** Design node
2609:870 states `gap: 96` with `justify: "between"` on a 343-wide frame whose two children are 159
and 92 — 159 + 96 + 92 = 347, so the design's own numbers do not fit its own frame, because Figma's
space-between ignores the gap and CSS does not. Written as `gap-24`, the heading was squeezed to
151px and wrapped: `158x32` became `151x64`. Closed with `gap-6`. **The check reported nothing about
this at any revision, at either width** — a wrapped heading is a `flow`-and-`gap` agreement and a
visible fault, and no channel looked at the line count.

**P5. The same thing on the desktop logo row, where it cannot be closed (design fault, standing).**
2560:871 states `gap: 120` with `justify: "between"` on a 1152-wide row, padded 40 each side, holding
five logos that sum to 718. 718 + 4x120 = 1198 against 1072 of room. Honouring the gap with
`lg:gap-30` clipped the fifth logo off the right edge of the page — confirmed in a screenshot, and
`scrollWidth` 1198 against `clientWidth` 1072. Dropping it to `gap-6 lg:justify-between` puts the
five logos at x = 184, 406, 640, 864, 1102 against the design's own 184, 405.8, 640.5, 864.3,
1102.4 — that is, within a pixel of where the design draws them, which is the strongest possible
evidence that 120 is residual.

**This is the run's one standing departure and it is not closed.** The page is right and the report
is at fault, in the specific sense that the design states a number its own frame contradicts. The
check agrees with the page on the pixels (I6: 178 of 51120 differ, "undistinguished") and reports
the departure anyway. It also placed it exactly, which is worth saying:

```json
"place":{"placed":"source","source":{"file":"src/routes/testimonials.tsx","line":120,"column":15,
  "component":"div"}}
```

**P6. The design's one `media` unit is a 1.3MB PNG behind a two-week link (open).** `from: 'drawn'`
on 2560:687:

```json
{"obtains":"url","url":"https://blobs.figma.com/blobs/us/download/figma-alpha/img/de3e/…",
 "expires":"Figma serves an image fill from a link it expires after no more than 14 days, so a
 caller that wants to keep the picture downloads it rather than keeping the link",
 "reason":"Figma serves the original image behind an image fill as a download and never as markup"}
```

A HEAD of that URL answers `200 image/png 1339649`. The page renders the slot as `bg-muted` at the
design's own `rounded-[12px]` and aspect. It is the single largest thing the check sees:
`unexplained` 2560:1509 at 119911 of 141376 pixels differing at 1440, and 2609:892 at 92574 of
106330 at 375, both `says: "unscored"`. Not closed, for two reasons that both stand on their own:
this run's rules forbid hand-downloaded assets, and a 1.3MB binary does not belong in an example
app. If the orchestrator wants the photo, the call is `curl` against the URL above into
`apps/examples/design-playground/public/` and an `<img>` in place of the `<div>`.

**P7. Four of the five logos already existed, in a route file that does not export them (project
fault).** `external_design_components` and `from: 'drawn'` agreed:

```json
{"name":"Logo55","tier":"app","exported":null,"importLine":null,
 "why":"Logo55 is declared inside src/routes/contact.tsx and is not exported, so this catalog knows
  it and no import line reaches it: render it where it is declared, or move it to a module of its
  own and export it"}
```

`obtain.ifMissing` says "Declare a named local component in the page file that needs it. Avoid
repeated inline markup and new shared files." With four components sitting in another route file,
that instruction has no answer that is not one of the two things it forbids — copying them is
repeated markup, moving them is a new shared file. I took the shared file:
`src/components/logos.tsx` now holds all five, `contact.tsx` imports the four it used, and the fifth
came from `drawn`'s own SVG export (`obtains: "file"`, 10539 bytes, viewBox `0 0 154 32`). The
advice and the catalogue's own `why` disagree, which is worth one line of either of them.

**P8. Three widths the design fixes and the page must not write (open, correctly).** Desktop 2560:677
is fixed at 760 of 1152 and 2560:687 at 369x369; mobile 2609:895 is fixed at 300. The page answers
with `lg:basis-2/3`, `lg:basis-1/3 lg:aspect-square` and nothing at all, landing at 752, 376 and 343. **None of the three is a departure.** The `reach` reading on 2560:677 is the one to quote,
because it is #1814's whole point:

> "the design fixes a width at the node itself that what it holds does not fill, and the padding at
> each end that comes to it is what this project calls `px-6`, so the length follows from what it
> holds and that padding instead of being pinned at the node … this reading tells them apart
> nowhere: it is reported and is no departure, and nothing here asks a page to write that length at
> the node"

The FAQ run had ten departures of exactly this shape, every one closable only by writing a pixel.
This run has none.

**P9. The design draws one testimonial for a carousel with two arrows (design gap).** Two more quotes
were written, in the design's voice. The same shape as the FAQ run's five invented answers, and the
same conclusion: a control the design draws needs something to control.

**P10. Border-box against Figma's inside stroke (neither side's fault).** The badge reads 103x30
against 102x28 and each arrow button 42x42 against 40x40. Listed so the table above is not misread
as drift. Correctly, nothing reported it.

## What was repaired, and whether it held

- **#1815, the narrow frame is measured at its own width — held, strongly.** 375 is in `measured` on
  every call of this run, including the first one against an empty page, where `unserved` was
  `[]` and both frames answered an evidential interval at their own width. The FAQ run never read
  below 641 in eight calls. This is the repair that made the rest of the run possible.
- **#1814, a `reach` says whether it tells the two sides apart — held, strongly.** Two `reach`
  readings. Desktop 2560:677 answers `discriminates: false` → `advisory` → no departure, on exactly
  the 760px-fixed node whose class produced ten unclosable departures last time. Mobile 2609:882
  answers `discriminates: true` and is still `advisory`, on a doubted pair. **The page wrote no
  width and no height and was never asked for one.**
- **#1798 / `growth` — held.** One `growth` reading, 2609:896, `discriminates: false` → `advisory`.
- **#1813, GOSPA — useful on its first outing.** See the section above: monotone under every edit,
  and it put a number on a pairing fault no verdict named.
- **#1819, a query says which frame its rows are of — held.** `from: 'edges'` answered
  `design: {file: "OeGlUQ32uOTCQS1uxqMzTL", node: "2652:2637"}` with
  `unasked: [{node: "2652:2638"}]`, so reading the wrong frame's rows by accident is no longer
  possible.
- **#1797 and `repair: true` — held, and the FAQ run's I5 is closed.** Five repairs fired over the
  run, each naming `from`, `moved` (`"keys"` and `"content"` both appeared) and a `why`. The
  style-only edit that the FAQ run could only shake loose by perturbing the tree was closed by
  `external_design_get({repair: true})`, exactly as `SKILL.md` says. The one trap left is that a
  stale answer looks identical to a fresh one — the mobile check answered byte-identical quality at
  revision 291 after two className edits, with nothing to say it was reading pre-edit geometry.
- **FAQ I10, a key repeating inside a capped list — repaired.** `unpaired` at `limit: 6` held six
  distinct keys.
- **#1787, the component catalogue does not depend on the visited route — held.** `seeds` read
  `mode: "personalized"`, `source: "declared"`, `routes: ["/about-us","/contact","/faq",
  "/pricing-01","/pricing-02","/team","/testimonials"]` from a browser that had only ever been on
  `/testimonials`.
- **#1816, pairs read outward from the design root — held, indirectly.** `invented: 0` on every
  check of both regions at every revision. No seat was made up; all the distance is in `missed`.
- **#1817, the unit declaration rests on the project's unit — held, with nothing to fire on.** No
  `unit` hint appeared. The project declares `--spacing: 0.25rem` and every pad and gap the design
  states is a whole multiple of 4, so the region is owed no declaration and makes none. The gap
  departure spells its amount `{token: "--spacing", as: "calc(var(--spacing) * 30)"}` — the
  project's own name for it.
- **#1818, a face that renders is not a face that exists — untested.** No type finding turned on a
  font. Both frames use Google Sans, which `__root.tsx` loads.
- **#1800 and #1810, the refusal floor — not exercised.** This run ran no negative control.

## What I would fix first

1. **I6 with I5.** A departure that fires on a reading whose own pixels are "undistinguished", in a
   region whose verdict is `broken`, with no `suspect` field to say which side is suspected. Those
   three together are the only thing standing between this page and `done`, and all three are about
   the answer rather than about the page.
2. **I9.** A container seated on its own grandchild is the one pairing fault left that costs real
   coverage — nine nodes at desktop against six at mobile — and it was cleared by accident.
3. **I3 with I11.** `unanswered` reports a transport limit under a name that says the pairing failed,
   and `measured` is redrawn every call. Both make an answer hard to quote.
4. **P4's blind spot.** A heading that wraps to two lines where the design draws one is a visible
   fault that no channel of this vocabulary looks at.

## The calls, in order

1. `git fetch` and `git rebase origin/main` onto **278ddf43b7**.
2. `get_metadata(OeGlUQ32uOTCQS1uxqMzTL, 2652:2638)` — the one Figma MCP call of the run. It
   confirmed the id and dumped the desktop subtree. It dumps the node it is asked for, so it could
   not list the variant's siblings and the `Mode=Dark` question stayed open, exactly as last time.
3. `list_tabs` → no server on this worktree. `turbo run dev --filter=design-playground-example --
   --port 3023`, `conciv auth link … --json` from the host directory, a Playwright persistent
   profile holding two pages at 1440x1000 and 375x900. Authorised in about three minutes. The
   `No page to call in` path worked a sixth time with no surprises. (Note for the next run: the two
   tabs came back from `list_tabs` in the reverse of the order they were opened, so read
   `innerWidth` before trusting which is which.)
4. `external_design_get` with both URLs against an empty route → both regions `not-yet`, one `setup`
   hint each, `accounted` 69 rows, `measured [375,1440,703,895]`, `unserved []`.
5. `external_design_query from: 'stated'` on each frame → 59 and 58 rows, every fill, stroke,
   radius, type style and auto-layout rule with its nearest project token. This is the call the page
   was built from and it remains the best part of the instrument.
6. `external_design_query from: 'drawn'` → the quote mark's SVG inline, the five logos as files on
   disk, the photo as a URL, and four of five logos matched to components already in the repo.
7. `external_design_components({limit: 40})` → the whole catalogue with `obtain` and its
   `components.json` evidence.
8. Build, then five rounds of `external_design_check` / `external_design_get({repair: true})`, plus
   `from: 'edges'`, `'ballots'` and `'culled'` to find out why the badge and the arrows orphaned.
9. `page_eval` and `page_screenshot` at both widths, and `page_click` through the carousel.
