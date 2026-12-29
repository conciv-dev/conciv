# The features grid is built from its design

Eleventh acceptance run of the design-pairing instrument, and the first on a section whose design is
dense with **component instances used as artwork** — four icons — and whose middle card is a frame
nested inside another frame with nothing but paint to tell them apart. The page is `/features` in
`apps/examples/design-playground`, built from Figma `OeGlUQ32uOTCQS1uxqMzTL`, page **Features
Section** (`90:2102`), component set **"Feature 3"** (`2570:1748`), frames `2570:1747` (Device=Desktop,
Mode=Light, 1440x796) and `2570:1746` (Device=Mobile, Mode=Light, 375x1324), both passed to
`external_design_get` in one array.

One `get_metadata` on the page id found the frames. The page holds two component sets. **Taken:**
`2570:1747` and `2570:1746` of "Feature 3". **Skipped:** `2570:1745` (Device=Mobile, Mode=Dark) and
`2570:1744` (Device=Desktop, Mode=Dark), out of scope because the playground renders the light theme;
`2534:16868`, a 3830x74 annotation frame named "." holding two text layers ("Three Columns Feature
with Icons" and its description), which is a caption and not a design; and the whole of "Feature 6"
(`2577:3409`), which the brief put out of scope.

Measured against **a3902a7c33899f5236f12970c3a5daceeb7a0109**
(`feat(design-playground): the features grid is built from its design`), which is this branch's tip
on `origin/main` at `d515b5bc5e`. Every number below was read off a live call against
`http://localhost:3071/features`, in two headless authorised pages at 1440x1000 and 375x900.

**Which door answered.** `served` read `{readerFormat: 2, readerStatus: "current", designSource: "the
Figma MCP the agent holds", age: 0, read: "fresh"}` on **every** `external_design_get`, **every**
`external_design_check` and **every** `external_design_query` with `from: 'stated'` of this run —
eleven such calls in all. Nothing answered `the Figma REST API` except the two controls, which pass
`document: null` by design and therefore read the REST door; their `served` reads `{readerFormat: 1,
readerStatus: "older", designSource: "the Figma REST API", age: 51561927, read: "stored"}`. Their
counts and this run's are not comparable and are not compared.

**How the document was handed back.** Six MCP answers — `get_metadata`, `get_design_context` and
`get_variable_defs` for each of the two frames — written into every `execute_typescript` program as
string literals and passed whole as `document`. Their lengths, read back inside the sandbox on every
call that carried them, were `[4092, 12871, 2170, 4004, 13222, 2148]`, and each program refused to
make a design call unless that list matched the verbatim answers held on disk. The 13 222-character
mobile design context arrived whole. Two mechanical notes for the next run:

- **The sandbox has no `fetch`.** `fetch('http://localhost:3071/…')` answers
  `ReferenceError: 'fetch' is not defined`, so a document cannot be read from the dev server from
  inside a program; literals are the only path, as `SKILL.md` says. A scratch
  `public/__features-doc.json` was written while testing that, never used by any call, and deleted
  before the commit.
- **`String.raw` is what makes the literals safe.** A `get_design_context` answer is full of `\/`
  inside class names; in a cooked template literal every one of those backslashes is dropped
  silently, which is an abridged document by another name. `String.raw` keeps them, and the four
  asset-constant lines (the only places with a backtick or `${`) are concatenated as ordinary
  quoted strings. The first attempt was one newline short on both contexts and the length guard
  caught it before a single design call ran.

## Instrument or page?

**16 findings. 7 are the instrument talking about itself; 9 are about the design or the page.**

|                                                | FAQ (#1812) | Testimonials | Bento   | Footer | Hero    | Login   | Navbar | this run    |
| ---------------------------------------------- | ----------- | ------------ | ------- | ------ | ------- | ------- | ------ | ----------- |
| findings, instrument / page                    | 13 / 8      | 11 / 10      | 8 / 10  | 8 / 11 | 7 / 13  | 8 / 12  | 9 / 8  | **7 / 9**   |
| page faults the instrument found and I closed  | 0           | 3            | 4       | 2      | 4       | 3       | 1      | **1**       |
| departures at the end, desktop + mobile        | 1           | 1            | 73      | 0      | 2 + 0   | 0 + 1   | 1 + 0  | **4 + 0**   |
| hints at an evidential width, at the end       | 0           | 40 + 40      | 40 + 40 | 0 + 0  | 67 + 56 | 8 + 14  | 12 + 0 | **31 + 0**  |
| `unserved` / `unanswered` on the final `get`   | 24 / 2      | 8 / 2        | 0 / 0   | 0 / 0  | 0 / 0   | 0 / 0   | 0 / 0  | **2 / 0**   |
| widths or heights written to close a departure | 0           | 0            | 0       | 0      | 0       | 0       | 0      | **0**       |
| design nodes seated, desktop / mobile          | —           | —            | —       | —      | 120/110 | 14 / 22 | 17 / 3 | **31 / 30** |

Every frame of this design has **34** nodes by `from: 'stated'`, on both frames, `unevaluable: []`.
Desktop ends at 31 of 34 and mobile at 30 of 34, and **every one of the seven missing seats is one of
the four icon instances.** Take the icons out and the page seats 31 of 31 and 30 of 30.

**The run's largest finding is that a component instance used as artwork cannot be seated at all when
the page draws it as an inline `<svg>`.** The design states a 32x32 node. The page renders an
`<svg>` measuring exactly 32x32 at the stated place. That `<svg>` is the best-fitting candidate the
solve considers by its own geometry term — and it carries `extent: 0` where each of its own `<path>`
children carries `extent: 1.0594902330423908`, so the children outscore their parent, the solve
takes a child or refuses the node outright, and the departure it then writes says the page lays the
node out at a length the design does not state (I1).

**The second is a cover that seats two design nodes on one page element and then reads the outer
node's statement on the inner element.** The design's featured card is a frame (`2071:11929`,
1px `--border`, white, radius 12, shadow) around a frame (`2071:11930`, a 4px top rule and the
padding). The page renders exactly those two, nested the same way. Both design nodes seat on the
inner one, the outer page element seats nothing, and the 1px inside stroke the design states for the
outer answers `violated` with `observed: "4px"` — the inner's top rule (I2).

## Verdict, GOSPA and intervals at both widths

Final `external_design_check`, one region each, each paired from the tab at that region's own width,
with the full six-answer `document` on every call:

```
2570:1747  Device=Desktop, Mode=Light                   verdict "broken"
  served   {readerFormat: 2, readerStatus: "current",
            designSource: "the Figma MCP the agent holds", age: 0, read: "fresh"}
  pairing  {read: "stored", revision: "396", age: 2300}
  quality  {score: 0.9256763868189475, distance: 2.5270028481557842, nodes: 34,
            seated: 31, kept: 31, localisation: 1.0270028481557845,
            missed: 3, invented: 0, fit: 0.9668708758659426, decided: 0.6817681687301312}
  departures 4
    [growth 2785:1456 -> /S0QHjA/pQL0TQ/496jZQ/1cGwbw/8u6kyA, suspect "page",  saw "nothing"]
    [stroke 2071:11929 -> /…/UcQc4A/RPq3fg, align "inside", suspect "page",    saw "differences"]
    [growth 2071:11929 -> /…/UcQc4A/RPq3fg, suspect "page",                    saw "differences"]
    [escape 2570:1723 -> /…/GYB-_g/ApkguQ/1, suspect "undecided",              saw "differences"]
  tentative [2071:11941]   lost 0
  unpaired  [2570:1506, 2570:1720, 3024:11783]
  unexpressible 4  [gap 2071:11921, gap 2071:11931, gap 3024:11814, escape 2570:1723]
  unexplained 7   largest [2071:11929, box {x:536,y:271,w:368,h:308}, 45248 px, 4039 differing, "moved"]
  measured [375,1440,362,421,429,438,451,466,492,549,703,895,
            1034,1084,1131,1209,1295,1312,1325,1530,1558,1596,1638,1713,1850]
  unserved 2   transportCut []   unsent []
  pixels.pairs 28

2570:1746  Device=Mobile, Mode=Light                    verdict "unsettled"
  served   {readerFormat: 2, readerStatus: "current",
            designSource: "the Figma MCP the agent holds", age: 0, read: "fresh"}
  pairing  {read: "stored", revision: "398", age: 1648}
  quality  {score: 0.9105296106181645, distance: 3.0419932389824065, nodes: 34,
            seated: 30, kept: 30, localisation: 1.0419932389824065,
            missed: 4, invented: 0, fit: 0.9652668920339199, decided: 0.5829662795302635}
  departures []   tentative []   lost 0   unexpressible 0
  unpaired  [2570:1503, 2570:1509, 2570:1716, 3024:11824]
  unexplained 5
    [2288:58,    {x:16,y:218,w:343,h:954}, 12278 px, 5229 differing, "unstated"]
    [2288:70,    {x:17,y:541,w:341,h:308}, 42668 px, 4039 differing, "unstated"]
    [3024:11826, {x:16,y:1264,w:165,h:40},  4350 px, 2141 differing, "unstated"]
    [3024:11822, {x:16,y:1204,w:343,h:100},13980 px, 1794 differing, "unstated"]
    [2570:1480,  {x:147,y:32,w:81,h:30},    1440 px,  171 differing, "unstated"]
  measured (the same 25 widths as the desktop call)
  unserved 2   transportCut []   unsent []
  pixels.pairs 25
```

`intervals` on the final `external_design_get`s (`limit: 200`, `repair: true`):

```
from the 1440 tab, both frames passed
  width 1440  hints 31  {flow: 22, escape: 4, growth: 2, stroke: 1, painted-by: 1, pad: 1}  unevaluable 0
  width  375  hints  0  {}                                                                  unevaluable 0
  22 further widths (421 … 1850)  hints 0 each                                              unevaluable 1 each

from the 375 tab, the mobile frame passed alone
  width  375  hints 0  {}   unevaluable 0
  16 further widths (421 … 1325)  hints 0 each   unevaluable 1 each
```

The `unevaluable` entries each read, verbatim:

```
Device=Desktop, Mode=Light states no reflow rule anywhere, so the design is evidence at the 1440px it
was drawn at and states nothing at 1534px: an auto-layout squeezed to another width is this reader's
arrangement and not the designer's, and where a design is responsive it says so in a second frame a
re-layout cannot read
```

That is correct and is not a finding: two frames are evidence at two widths, not across two bands.

**`unserved` names two widths, on every call of both frames:**

```
{width: 585, instead: 1440, reason: "the page changed structure more often than this interval had its
 share of the probes to pin, and the call kept the rest for the intervals after it, so this one is
 unestablished"}
{width: 362, instead: null, reason: "no frame of this target is drawn at or below 362px and a frame
 states nothing narrower than it is drawn, so the frames this target does state (375px, 1440px)
 govern nothing at this width"}
```

Both are honest statements about the evidence and neither is a finding.

**Reproducibility.** Two consecutive mobile checks, the second pinned, with nothing between them,
answer byte-identical `score`, `seated`, `revision`, `departures`, `pixels.pairs` **and `measured`**.
The same pair on the desktop region agrees on everything except `measured`, which is I5.

## What was built

`/features` renders one `<main>` holding one `<section>`: a centred `Badge`, a two-line headline, a
row of three feature cards — the middle one lifted with a shadow and a 4px top rule — and a footer
pairing an asterisk note with a pill `Button`. One file,
`apps/examples/design-playground/src/routes/features.tsx`, 95 lines. **No asset was downloaded and
nothing was added to `public/`.**

The four icons are `Box`, `CodeXml`, `CirclePlay` and `Asterisk` from `lucide-react`, which
`team.tsx:73` and `faq.tsx` already establish as the project's icon source. Each was checked path for
path against the design's own export, fetched to `/tmp` and deleted:

| design export            | lucide geometry at 24                                      | scale | verdict |
| ------------------------ | ---------------------------------------------------------- | ----- | ------- |
| `box` 32 viewBox         | `M21 8a2 2 0 0 0-1-1.73…` `m3.3 7 8.7 5 8.7-5` `M12 22V12` | 4/3   | exact   |
| `code-xml` 32 viewBox    | `m18 16 4-4-4-4` `m6 8-4 4 4 4` `m14.5 4-5 16`             | 4/3   | exact   |
| `circle-play` 32 viewBox | play polygon + circle r10                                  | 4/3   | exact   |
| `asterisk` 16 viewBox    | `M12 6v12` `M17.196 9 6.804 15` `M6.804 9l10.392 6`        | 2/3   | exact   |

`3.3 × 4/3 = 4.4` against the export's `M4.40007`, `14.5 × 4/3 = 19.3333` against `M19.3333`,
`17.196 × 2/3 = 11.464` against `M11.464` — the design's icons are Lucide's at its own coordinates.
Only the stroke weight had to be written down: the three 32px exports draw `stroke-width="1.5"` in a
32 viewBox, which is 1.5 CSS px, and Lucide renders `strokeWidth × size / 24`, so `strokeWidth={1.125}`;
the 16px asterisk export carries no `stroke-width` at all and so draws the SVG default of 1 CSS px,
which is `strokeWidth={1.5}` at 16. Measured on the page: `stroke-width: 1.125px`, `32px × 32px`.

Reused rather than rebuilt: `Badge` with `variant="outline"` (the design's white fill, 1px
`--border` and 999px radius), at `px-3 py-1 text-sm font-normal gap-1.5`, which is the design's 12 / 4
/ 14 / 20 / 6 exactly, following `faq.tsx:64`; and `Button` with `size="lg"`, whose `h-10` is the
design's stated 40 and whose base `text-sm font-medium gap-2` is the design's 14 / 500 / 8, with
`rounded-full px-5` for the 999px radius and the stated 20px padding.

**No width and no height is written in any class, bracket or `calc`.** A scan of the file for `w-[`,
`h-[`, `size-[`, `max-w-[`, `min-w-[` and `calc(` returns nothing. The numbers in the file are:

- `size-8` on the three card icons and `size-4` on the asterisk. **These are the two places the file
  states a box.** The design states 32x32 and 16x16 for those nodes; Lucide's own default is 24 and
  renders 24 without them. They follow `team.tsx:73` and `faq.tsx:51`, and they are recorded here
  rather than hidden.
- `strokeWidth={1.125}` and `strokeWidth={1.5}` — stroke weights, not boxes.
- `border-t-4` on the featured card's inner frame — a stroke weight, and the design context's own
  word for it.
- `rounded-[12px]` — the design's `radius/radius-12`, for which the project has no token
  (`--radius-lg` is 10px and `--radius-xl` is 14px); `faq.tsx:48` already writes it this way.
- `leading-[1.5]` on the card titles — the design's 30px line on a 20px face, written as a ratio
  rather than a length, as `faq.tsx:53` does.
- `tracking-[-1px]` on the headline — the design's `font/letter spacing/regular`, as `team.tsx:106`
  and `faq.tsx:70` write it.
- `min-w-px` — the design context's own class on every `flex-1` node.

Every place the design fixes a layout dimension is a relationship instead:

- the banner is `px-4 py-8 xl:p-20`, which is the design's 16/32 at mobile and 80 at desktop, and
  `gap-8 xl:gap-16` is its 32 and 64;
- the three columns are `flex-1 min-w-px` inside a row of `xl:gap-6` inside `xl:px-16`, so at 1440
  each comes to 1152 − 48 = 1104 ÷ 3 = **368**, which is the width the design fixes on the middle
  card and leaves the other two to fill. Nothing is written down;
- the cards stack with `gap-2` outside and `gap-4` inside at mobile — the design's 8 and 16 — and go
  to a row at `xl`;
- the headline flows as one paragraph at mobile and takes `<br className="hidden xl:inline" />` at
  desktop, which is the design's two drawn lines without its 467px;
- the card title is `font-bold xl:font-semibold`, because the design draws the same text Bold at
  mobile and SemiBold at desktop (P5);
- the footer note is `w-full justify-center` at mobile and `xl:w-auto xl:justify-start` at desktop,
  which is the design's "fill and centre" against its "hug" (P1).

Measured against the frames, at the end:

|                | design @1440      | page @1440               | design @375      | page @375                 |
| -------------- | ----------------- | ------------------------ | ---------------- | ------------------------- |
| root           | 1440x796 @0,0     | 1440x**804** @0,0        | 375x1324 @0,0    | 375x**1336**              |
| header group   | 1280x124 @80,80   | 1280x**126** @80,80      | 343x152 @16,32   | 343x**154**               |
| badge          | 79x28 @680.5,80   | **80.4x30** @679.8,80    | 79x28 @148,32    | **80.4x30** @147.3,32     |
| headline       | 467x80 @406.5,124 | 1152x80 @144,**126**     | 343x108 @16,76   | 343x108 @16,**78**        |
| cards row      | 1280x304 @80,268  | 1280x**310** @80,**270** | 343x944 @16,216  | 343x**954** @16,**218**   |
| card 1         | 368x304 @144,268  | **367.3x306** @144,270   | 343x304 @16,216  | 343x**306** @16,218       |
| card 2 (outer) | 368x304 @536,268  | **369.3x310** @535.3,270 | 343x304 @16,536  | 343x**310** @16,**540**   |
| card 2 (inner) | 368x304 @536,268  | **367.3x308** @536.3,271 | 343x304 @16,536  | **341x308** @17,541       |
| card 3         | 368x304 @928,268  | **367.3x306** @928.7,270 | 343x304 @16,856  | 343x**306** @16,**866**   |
| icon           | 32x32 @176,308    | 32x32 @177,**311**       | 32x32 @48,256    | 32x32 @49,**259**         |
| card title     | 304x60 @176,364   | **301.3x60** @177,367    | 279x60 @48,312   | **277x60** @49,315        |
| footer group   | 1280x80 @80,636   | 1280x80 @80,**644**      | 343x100 @16,1192 | 343x100 @16,**1204**      |
| footer row     | 388x20 @526,636   | **387.8x20** @526.1,644  | 343x40 @16,1192  | 343x40 @16,1204           |
| button         | 165x40 @637.5,676 | **164.6x40** @637.7,684  | 165x40 @16,1252  | **164.6x40** @16,**1264** |

Every box the design states is matched to within the 1px-a-side the CSS border box adds (P2) and the
sub-pixel the webfont costs (P9); nothing else differs. `scrollWidth` equals `clientWidth` at 375,
1024, 1279, 1280 and 1440, so nothing overflows at any width either side of the breakpoint, and the
layout flips at exactly 1280, checked at 1279 (`br` `display: none`, banner `px-4 py-8`, cards
stacked) and 1280 (`br` `display: inline`, banner `p-20`, three columns of 314).

## Instrument — 7

### I1. A 32x32 design icon cannot seat on the `<svg>` that measures 32x32: the `<svg>` scores `extent: 0` where each of its own `<path>` children scores 1.0595, so the children outscore their parent, and the departure then says the page lays the node out at a length the design does not state. NEW, and the finding of the run.

Four icon instances, four outcomes, none of them the `<svg>`:

```
desktop, revision 396   2570:1506 (box)        orphan, refusedWhy "priced-out"
                        2570:1720 (code-xml)   orphan, refusedWhy "priced-out"
                        3024:11783 (asterisk)  orphan, refusedWhy "priced-out"
                        2570:1723 (circle-play) matched -> /…/GYB-_g/ApkguQ/1
mobile,  revision 398   all four orphan, refusedWhy "priced-out"
```

`from: 'observations'` names what those keys are. `…/GYB-_g/ApkguQ` is the `<svg>`, box
`961.67,311 32x32`; `…/GYB-_g/ApkguQ/1` is a `<circle>`, box `964.34,313.67 26.67x26.67`, carrying
`unitKey` back to the `<svg>`. So the one icon that seated, seated on a sub-path two thirds its size.

The ballots for `2570:1506`, sorted by score:

```
["…/GYB-_g/ApkguQ/0",       3.197944773383207, chosen: false,
   {geometry: 1.6983979874630328, extent: 1.0594902330423908, family: 0.44005655287778345, …}]
["…/GYB-_g/ApkguQ/1",       2.6478923624598982, chosen: false,
   {geometry: 1.148345576539724,  extent: 1.0594902330423908, family: 0.44005655287778345, …}]
["…/h1M26g/GYB-_g/ApkguQ",  2.482182337070973,  chosen: false,
   {geometry: 2.0421257841931895, extent: 0,                  family: 0.44005655287778345, …}]
```

The third row is the `<svg>`. Its geometry term, **2.0421**, is the highest of any candidate for that
node — it is the element that measures 32x32 at the stated place — and its `extent` is **0**, which
costs it 1.0595 and the seat. The top candidate is then refused:

```
refusedWhy "priced-out", prices {candidateKey: "…/ApkguQ/0", score: 3.197944773383207,
  left: 3.161273261405369, right: 0.9032663427042483, gain: -0.8665948307264104}
```

`extent` is 1.0594902330423908 on every leaf that seated anywhere in this run — the badge
(`2570:1485` → `yvRjUw`, 1.0595), every text run, every `<path>` — and 0 on the `<svg>`. For
`2570:1723`, the same shape with the ranking one row apart: `ApkguQ/1` at 3.2760 (geometry 1.7765 +
extent 1.0595) against the `<svg>` at 2.4381 (geometry 1.9981 + extent 0).

The departure that follows is where the answer stops being true of itself. `from: 'findings'`,
revision 396:

```
kind "escape"  design 2570:1723  verdict "violated"  stands "confident"  saw "differences"
states.why "The check found a difference in width. The reader found no authored name on either side
  (the project names size with --spacing, the nearest of them further from the 32px the design states
  than one step of the scale it belongs to, so no token of the project names it)."
observed   "the page lays this node out at a length the design does not state, and one of the two
  sides holds nothing with an area along that axis, so its length is no sum of terms this reader can
  take apart…"
```

**The page lays that node out at exactly the length the design states.** The design states 32px;
`size-8` is 8 × `--spacing` = 32px exactly, and the `<svg>` measures `32px × 32px` by
`getComputedStyle`. Both halves of the sentence are false of the page: the project's own `--spacing`
scale names 32 on the nose, and the element the reader is describing is a 26.67px `<circle>` it chose
over the 32px `<svg>` beside it.

**What would show this is not an instrument defect, and what each check answered:**

- _the page does not render a 32x32 element there._ It does: `…/GYB-_g/ApkguQ` is an `<svg>` at
  `961.67,311 32x32`, against a stated 32x32 at `960,308`, and the 1.67/3 is P2's border cascade.
- _the `<svg>` was culled before the solve saw it._ It was not. `from: 'culled'` for `2570:1506`
  answers `{kept: 16, considered: …, cutoff: 0.5098317148543551}` and the `<svg>` is not among the
  dropped; it is in `from: 'ballots'` with the highest geometry term of the eight.
- _several vector paths count as one graphic, so the units differ (trap 2)._ That would explain a
  node seating on a parent, not a node seating on one child of three while its siblings score the
  same `extent`; and `from: 'observations'` lists the `<svg>` and each `<path>` as separate rows with
  separate boxes.
- _the icon is not an accounting unit, so nothing is owed for it._ That is true of `accounted` and is
  itself I6; it does not explain a refusal, because the node is counted in `quality.nodes`, listed in
  `unpaired` and answered by `from: 'stated'` as one of the frame's 34.

**The counterfactual, run rather than assumed.** Wrapping each icon in `<span className="block size-8
shrink-0">` — which is the structure the design itself states, a 32x32 frame holding a graphic —
changed nothing: at revision 393 the same three nodes were `orphan` with the same `priced-out`, and
reverting the wrapper returned `quality.score` to the digit it had before it
(0.9256763868189475 at revisions 391 and 396; 0.9275670850724969 with the wrapper). **Not worked
around**, and the wrapper is not in the shipped page, because it bought nothing and the page does not
need it.

### I2. A cover seats the design's outer card and its inner frame on the same page element, leaves the outer page element unseated, and then reads the outer node's 1px inside stroke on the inner element's 4px top rule. NEW.

Final desktop edges, revision 396:

```
["2071:11929", "/…/X1lxzg/UcQc4A/RPq3fg", "matched", "part-of", coverLevel 0]
["2071:11930", "/…/X1lxzg/UcQc4A/RPq3fg", "matched", "part-of", coverLevel 1]
```

`2071:11929` is the design's featured card — white fill, 1px `--border`, radius 12, `shadow/lg` — and
`2071:11930` is the frame inside it that carries the 4px `card-foreground` top rule and the
`px-32 py-40`. Both seat on `/…/RPq3fg`, which is the page's **inner** div. `/…/UcQc4A`, the page's
outer card, seats nothing; its own ballot for `2071:11929` scored **3.5117** against the inner's
**3.6132**, a margin of 0.1016, and losing by that margin left it with no node at all. The mobile
frame does the same thing at revision 398 (`2288:70` and `2288:71`, both `part-of` `/…/RPq3fg`).

The reading that follows, `from: 'findings'` at revision 396:

```
kind "stroke"  design 2071:11929  verdict "violated"  stands "confident"  saw "differences"
states {align: "inside", sides: [],
        color: {token: "--border", as: "var(--border)", binds: {rung: "variable", name: "border"}},
        weight: {binds: {rung: "variable", name: "border"}}}
observed "4px"
placed   src/routes/features.tsx:68:15
```

`features.tsx:68` is the inner div, whose only border is `border-t-4 border-card-foreground`. The
outer card is `features.tsx:67`, and `getComputedStyle` on it reads
`border-top-width: 1px`, `border-top-color: oklch(0.922 0 0)` — which is `var(--border)` — plus
`border-radius: 12px`, `background-color: oklch(1 0 0)` and the two-layer `shadow/lg`. **The page
draws exactly the stroke the design states, on exactly the element the design states it on, and the
check reads a different element and calls it violated.**

**What would show this is not an instrument defect:**

- _the page renders one element there, not two._ It renders two, both measured:
  outer `535.3,270 369.3x310`, inner `536.3,271 367.3x308`.
- _the two are indistinguishable, so either seat is as good._ They differ in four painted
  properties at once: background (`oklch(1 0 0)` against `rgba(0,0,0,0)`), border width (1px all
  round against 4px top only), radius (12px against 0) and shadow (two layers against none). The
  check's own `painted-by` advisory for the same node says so in as many words:
  `rgba(0, 0, 0, 0) on /…/UcQc4A/RPq3fg, painted by /…/UcQc4A 1 above`.
- _the outer element carries no 1px `--border` stroke._ It carries exactly that, measured above.

The `growth` departure on the same node is the same mis-seat read a second way, and `declared`
reports two `not-equivalent` claims at `src/routes/features.tsx:70:15`. **Not worked around**; the
page already renders the design's own structure and there is nothing above it to change.

### I3. `accounted` never carries the mobile frame's rows, on a fresh read from the door that answered. NEW.

`accounted` is documented as "the inventory of what the page owes… read off the design alone, so it
answers on an empty page", "one row per design node that is an accounting unit or holds one". Two
calls, the same document, the same commit:

```
get, 1440 tab, both frames passed    accounted 30 rows, all "on-page", all 30 keys of 2570:1747
                                     served {designSource: "the Figma MCP…", age: 0, read: "fresh"}
                                     unsent []   limit 200
get,  375 tab, mobile frame alone    accounted 0 rows
                                     served {designSource: "the Figma MCP…", age: 0, read: "fresh"}
                                     unsent []   limit 200
```

The mobile frame has rows in neither. `from: 'stated'` on it, with the same document on the same
call, answers `total: 34, unevaluable: []`.

**What would show this is not an instrument defect:** `SKILL.md` names two explanations for an empty
`accounted`, and says to read `served` before believing the page owes nothing — "a design answered
from an old stored read, or from one `served.read: 'unchecked'`… can carry no rows at all". Neither
holds: `read` is `fresh`, `age` is 0, `designSource` is the MCP door, and `unsent` is empty so
nothing was cut. The remaining possibility, that the mobile frame genuinely holds no accounting
units, is refused by the desktop frame's 30 rows for a structurally identical frame and by
`from: 'stated'`'s 34. **Not worked around**; read `from: 'stated'` or `from: 'edges'` instead.

### I4. The mobile region seats 30 nodes at 375 and writes zero `intervals[].hints` there. Standing — the Navbar run's I4, reproduced on a different section and from a tab at the region's own width.

```
width 375   hints 0  {}   unevaluable 0        (from the 375 tab, mobile frame passed alone)
width 1440  hints 31 {flow: 22, escape: 4, growth: 2, stroke: 1, painted-by: 1, pad: 1}  unevaluable 0
```

`SKILL.md` states that three kinds are written with no comparison to the page at all: "a `flow` for
every paired auto-layout node, a `media` for every paired image node, and one `escape` proposing
`--space` per region". The mobile frame's `2288:52`, `2288:53`, `2288:54`, `2288:58`, `2288:59`,
`2288:60`, `2288:61`, `2288:62`, `2288:67` and a dozen more are auto-layout in the design context
(`flex`, `items-start`, `justify-center`), and all of them are `matched` at revision 398. The desktop
region, from its own tab, writes 22 `flow` hints for the same shapes. Zero arrive at 375.

**What would show this is not an instrument defect:** that 375 is not an evidential width, or that
the nodes are not paired, or that total agreement explains the silence (trap 3). All three fail.
`unevaluable` is `[]` at 375 while every other interval of the same answer is populated, so 375 is
governed; `from: 'edges'` at revision 398 shows 30 `matched`; and agreement cannot explain a `flow`,
which is written without comparing to the page. **Not worked around.**

### I5. Two consecutive checks of the same stored revision, nothing between them, answer different `measured` lists — and the pinned one's list is the width set the _other_ tab's sampling produced. NEW.

`SKILL.md`: "`measured` lists the sampled widths returned to this call. As `sampling` explains, get
and check select the same widths for the same layout, viewport and design frame widths."

```
design_check(2570:1747)            rev 396  score 0.9256763868189475  seated 31  departures 4
  measured [375,1440,362,421,429,438,451,466,492,549,703,895,
            1034,1084,1131,1209,1295,1312,1325,1530,1558,1596,1638,1713,1850]   (25)

design_check(2570:1747, pin: true) rev 396  score 0.9256763868189475  seated 31  departures 4
  measured [375,1440,362,366,429,438,445,456,471,499,555,604,703,895,
            1039,1095,1144,1215,1296,1320,1336,1534,1551,1599,1652,1716,1845]   (27)
```

Same call, same tab at 1440, same page, same revision, same score to the last digit, nothing between
them. The second list is 27 widths, not 25, and 13 of its entries are not in the first. Those 27
widths are the ones the **375 tab's** `external_design_get` sampled a few calls earlier
(`421 → 429`, `451 → 445`, `1034 → 1039`, `1312 → 1320`, and `1336`, which no call from the 1440 tab
has ever named). A pinned call measures nothing by design — and it answers with the widths of a
sampling run that happened in another browser page.

**What would show this is not an instrument defect:** that the two calls differed in layout, viewport
or frame width (they did not: one tab, one page, one revision, nothing edited); or that `measured`
means the widths some pairing was once settled against rather than "the widths returned to this
call" (then the unpinned call, which re-measures, would be the one carrying the stale list, and it is
not). The same pair of calls on the mobile region answered **identical** `measured` lists, so this is
not simply "the sampler is adaptive". **Not worked around.**

### I6. The four component instances are counted in `quality.nodes`, listed in `unpaired` and seated or refused in `edges`, and never appear in `accounted`. Standing — the Navbar run's I9, now on four nodes of each frame.

```
from: 'stated'  2570:1747   total 34   includes 2570:1506, 2570:1720, 2570:1723, 3024:11783
accounted       2570:1747   30 rows    includes none of the four
quality.nodes   2570:1747   34
unpaired        2570:1747   [2570:1506, 2570:1720, 3024:11783]
from: 'edges'   2570:1747   35 rows, including all four of them
```

30 + 4 = 34 exactly, on both frames. **What would show this is not a defect:** that a component
instance is deliberately not an accounting unit. That is plausible and may well be the intent; what
is not reconcilable is that the same four nodes are then counted in `nodes`, listed in `unpaired`,
and given edges — so three of the four answers treat them as nodes the page owes and one does not.
**Not worked around.**

### I7. An `unread` entry says the design source wrote the words of a node "nowhere a reader of its code can see", and the code it read writes them. NEW, small.

The fourth `unread` entry of every `external_design_get` of this run:

```
{facts: ["text"], how: "unspoken", nodes: ["2785:1456"],
 reason: "get_design_context wrote class names for 8 text nodes of this design and the words of 1 of
  them nowhere a reader of its code can see, so those nodes state what their type is and not what it
  says; the REST API reads the words of every one"}
```

The document that call was handed writes, under `data-node-id="2785:1456"`:

```html
<p className="leading-[var(--font\/lineheight\/4xl,40px)] mb-0">Designed for Developer Flow</p>
<p className="leading-[var(--font\/lineheight\/4xl,40px)]">Helping them to Get Started</p>
```

The words are there, in the node's own two children, which is how `get_design_context` writes any
multi-line text. The count is right — 8 text nodes, one of them multi-line — and the sentence about
it is not: they are somewhere a reader of its code can see, one level down.

**What would show this is not an instrument defect:** that the words are genuinely absent (they are
quoted above, from the literal this run passed, whose length the call verified); or that the entry
means "not attributable to that node id", which would be a true and useful statement — but it is not
the statement the entry makes, and the page was built from those words. **Not worked around**, and
nothing was lost by it: the headline reads correctly at both widths.

### Recorded, not filed

- **`quality.score` bit-identical across a page edit that closed a real departure.** Revision 391
  (five departures, including the `flow` on `3024:11814`) and revision 396 (four departures, that one
  closed) both answer `score 0.9256763868189475, distance 2.5270028481557842, seated 31, missed 3`.
  The brief names this as known and by design — GOSPA reads the evidence a pairing carries for its
  seats, not what those seats draw — and `SKILL.md` says so in as many words. Fifth record of it. No
  fix attempted and not counted above.
- **Pixel-evidence demotion was not refiled.** One departure of this run carries `saw: "nothing"`
  (the headline `growth`); it is treated as carrying a real fault, as the proved negative on 11 110
  findings requires.
- **No injected off-screen iframe appeared.** `scrollWidth` equals `clientWidth` at 375, 1024, 1279,
  1280 and 1440.
- **The red boxes in `page_screenshot` are the plugin's overlay, not the page.** `getComputedStyle`
  on the page's own `<svg>` reads `outline: oklab(0.708 0 0 / 0.5) none 3px` — `none` — at every one
  of those five widths, in a headless browser that never loaded the widget.
- **The three other `unread` entries are honest statements about the MCP, not defects.**
  `{facts: [opacity, reflow, constraints, ink], how: "uncarried"}`; `{facts: [tokens],
  how: "uncarried"}`; and `{facts: [sizing], how: "unspoken"}`, which names the three nodes it
  affects (`2570:1485`, `3024:11814`, `3024:11781`) and says it wrote a growth word for 31 of the 34.
  None carries an `instead`, which is correct: no further call closes them.
- **`get_variable_defs` did not 403 on this file this time.** Both frames answered a full defs table.
- **The `declared` pass is honest about what it cannot claim.** Its entries read `place-shared` at
  `src/routes/features.tsx:35`, `:39`, `:40` and `:41` — the `Panel` component, which three cards
  render — and `not-equivalent` at `:70`, which is I2 seen from the stamp's side.
- **`quality.nodes` did not over-count this run.** Both frames answer `nodes: 34` against 34 stated
  nodes, and the one cover of the run produces two edge rows for two design nodes rather than two
  rows for one. The Navbar run's I6 shape did not recur here; the cover defect it exposed did (I2).

## Page or design — 9

### P1. The design's footer row hugs and starts at desktop; the page filled and centred. Page fault, found by the instrument, closed.

The only departure the instrument found that was genuinely the page's:

```
{kind: "flow", design: {model: "fom", key: "3024:11814"}, target: "/…/e6K6Zw/NcC0ZQ",
 axis: "row", wrap: "none", align: "center", justify: "start", suspect: "page"}
observed "axis=row, wrap=none, align=center, justify=center"
```

The design draws the asterisk note hugging its content at desktop (`shrink-0`, 388 wide in a 1280
row) and filling at mobile (`w-full`, `justify-center`). The page had written the mobile rule at both
widths. Closed with `xl:w-auto xl:justify-start` at revision 393: the departure is gone at 396, the
row measures 387.8x20 at 526.1 against a stated 388x20 at 526, and nothing moved on screen — which
is exactly the kind of statement a human eye does not catch and the instrument does.

### P2. Figma's inside stroke and the CSS border box differ by one pixel a side, and this run leaves it open. Standing from the Navbar run's P3 and P4, not closed here.

Every bordered element is 2px larger than the design states, and the featured card's 4px top rule
adds 4 more:

| element           | design | page | cause                         |
| ----------------- | ------ | ---- | ----------------------------- |
| badge             | 28     | 30   | 1px border a side             |
| card 1 and card 3 | 304    | 306  | 1px border a side             |
| card 2 (outer)    | 304    | 310  | 1px a side + the 4px top rule |
| header group      | 124    | 126  | the badge                     |
| cards row         | 304    | 310  | the tallest card              |
| root @1440        | 796    | 804  | the sum of those              |
| root @375         | 1324   | 1336 | the badge + three cards       |

Those 12px at mobile are what the mobile `unexplained` list is made of: the button differs in 2141 of
4350 weighed pixels because it sits at y 1264 against a stated 1252, and `2288:58` differs in 5229 of
12 278 because every card edge below the first is 2 to 10px low. Nothing in the page is wrong at any
of those places; the boxes are displaced by the stroke model.

The Navbar run closed its version of this with `inset-ring-1 inset-ring-border`, a box-shadow that
draws the same 1px in the same token inside the same box and adds nothing — at the cost of its I3,
a `stroke` departure reading `observed: "0px"` on every element that uses it. **This run does not
adopt it, and says why rather than hiding it:** the design context's own word for this border is
`border border-[var(--border,#e5e7eb)] border-solid`, the project's own `Badge` and `faq.tsx` write
`border`, and converting four elements would trade an exact box for four departures of a defect
another record already carries. Open, with the measurement above.

### P3. The design fixes the headline at 467px and the page fills. Open by construction; closing it means writing a width.

```
{kind: "growth", design: 2785:1456, axis: "width", states: "fixed", builds: "fill",
 discriminates: true, authored: {authored: "utility", utility: "w-full"}, suspect: "page",
 saw: "nothing"}
```

The design draws the headline in a 467px box so that it breaks after "Flow". The page gets the same
two lines from `<br className="hidden xl:inline" />` in a box that fills its parent, and centres the
text, so the drawn result is the same glyphs on the same two lines. The reading says itself that it
"hands over no instruction to fix the length"; the only way to close it is `w-[467px]`, which the
brief forbids and which would break the moment the copy changed. Open.

### P4. The design fixes the featured card at 368px while its two siblings fill. Open; the page makes all three fill and arrives at 368.

`2071:11929` is `w-[368px] shrink-0` in the design context where `2071:11919` and `2071:11939` are
`flex-[1_0_0] min-w-px`. 1152 − 48 = 1104, and 1104 ÷ 3 = 368, so the design's fixed number is the
number its own layout would have produced. The page writes `xl:flex-1 xl:min-w-px` on all three, and
measures 367.3 / 369.3 / 367.3 at 1440 — the 0.67 is P2's border taking its share of the free space.
The `growth` departure stands, with `discriminates: true`, and the page is the responsive one.

### P5. The design draws the same card title SemiBold at desktop and Bold at mobile. Design finding, honoured rather than resolved.

`get_design_context` writes `'Google_Sans:SemiBold'` with `font/weight/semibold` on `2071:11927`,
`2071:11937` and `2071:11947`, and `'Google_Sans:Bold'` with `font/weight/bold` on `2288:68`,
`2288:78` and `2288:88` — the same three strings, at the same 20px/30px, in the same
`card-foreground`. `get_variable_defs` confirms it: the desktop frame's table holds `xl/semibold`
and the mobile frame's holds `xl/bold`. The page writes `font-bold xl:font-semibold`, which is what
the two frames state and reads as a deliberate weight step. Worth taking to the design: if it is not
deliberate, one of the two frames is wrong.

### P6. The design's featured card states a 4px top rule inside a box whose own padding already fills it. Design finding.

`2071:11930` is 368x304 with `py-[40px]` around a 224-tall child: 40 + 224 + 40 = 304 with nothing
left for the `border-t-4`. Figma draws the stroke inside and the numbers still read 304; CSS adds the
4 and the card comes to 310 against its siblings' 306. The page does not reproduce the contradiction
and does not hide it either — it writes the design's own `border-t-4` and lets the card be 4px
taller, which is what the stated paint costs in a box model that honours it. Worth taking to the
design: either the rule is outside the 304 and the card is 308, or the padding is 38 on top.

### P7. Three tokens the project has are near but not equal to what the design states, and one has no token at all. Project finding, open.

| design states               | project token              | project value      |
| --------------------------- | -------------------------- | ------------------ |
| `border` `#e5e7eb`          | `--border`                 | `oklch(0.922 0 0)` |
| `Outline/Border` `#e5e7eb`  | `--border`                 | `oklch(0.922 0 0)` |
| `Default/Content` `#f9fafb` | `--primary-foreground`     | `oklch(0.985 0 0)` |
| `radius/radius-12` `12px`   | — (`lg` is 10, `xl` is 14) | `rounded-[12px]`   |

The matches that are exact: `background` and `card` `#ffffff` = `--background` / `--card`;
`foreground` and `card-foreground` `#030712` = `--foreground` (`oklch(0.1296 0.0274 261.69)`);
`Default/Background` `#030712` = `--primary`; `muted-foreground` `#4b5563` = `--muted-foreground`
(`oklch(0.4461 0.0263 256.8)`). The colour token set is closed; no token was added, renamed or
invented, and no hex or `color-mix()` was written. This is the Login run's P10 and the Navbar run's
P5 on the same tokens.

### P8. The design gives two widths, the content needs a third, and nothing the instrument reads can weigh the breakpoint. Open by construction.

The desktop row needs 3 × 368 + 2 × 24 = 1152 of content, plus the row's own 128 and the banner's
160 = **1440**, so 1440 is the only width at which the desktop frame is exact. `xl` (1280) was
chosen as the flip: at 1280 the three columns come to 314 each and nothing overflows
(`scrollWidth` 1280 = `clientWidth`), and at 1279 the mobile stack is already in place with its own
`px-4 py-8`. `lg` (1024) was measured too: it fits (992 of content, three 304-wide columns) but the
card text falls to a single line of 926px, which neither frame states. Between 376 and 1279 the page
shows the mobile layout and between 1280 and 1439 the desktop one. Neither frame is evidence
anywhere in that band — every interval the sampler put there answers `unevaluable` with the reason
quoted above — so the instrument never weighs the choice, in either direction. This is not a defect
in anything; it is the shape of the evidence.

### P9. The webfont's metrics against Figma's cost under a pixel per run of text. Open and not closable.

Button 164.6 against a stated 165; the footer note 363.8 against 364; the badge's own content 80.4 −
2 = 78.4 against 79. The design's `get_design_context` names the face `Google_Sans` and the page
loads Google Sans 400/500 from Google Fonts. Nothing to fix; writing a width to close it is exactly
what the brief forbids.

## The two controls, on this commit

Both were run against **a3902a7c33**, with the Team design
`https://www.figma.com/design/OeGlUQ32uOTCQS1uxqMzTL/Shadcn-Space?node-id=2683-1097`, by navigating
the same 1440px tab with `external_tanstack_navigate`, calling
`external_design_get({design, page: null, region: null, document: null, limit: 200})` and counting
with `external_design_query({from: 'edges', route, design, where: 'kind == "fom-dom"', limit: 200})`.
Both read **the Figma REST API**, because `document` is null for them by design.

**Negative control — Team design against `/about-us`: 0 of 54 accounted, 0 seated. No regression.**

```
route         /about-us
designSource  the Figma REST API   (readerFormat 1, readerStatus "older", read "stored")
edges         total 66   states {orphan: 66}   unevaluable []
accounted     54         states {unmatched: 54}
unpaired      66
regions       [{region: {model: "fom", key: "2683:1097"}, verdict: "unsettled"}]
intervals     width 1440 -> 1 hint; 19 further widths -> 0 hints each
unsent        []
```

Every one of the 66 `fom-dom` edges is `orphan` and `unevaluable` is empty, so the count establishes
itself. **Nothing above zero. The maintainer's verified zero holds.**

**Positive control — the same design against `/team`: 54 of 54 on-page, 70 of 70 edges matched.**

```
route         /team
designSource  the Figma REST API   (readerFormat 1, readerStatus "older", read "stored")
edges         total 70   states {matched: 70}   unevaluable []
accounted     54         states {on-page: 54}
unpaired      0
regions       [{region: {model: "fom", key: "2683:1097"}, verdict: "done"}]
intervals     width 1440 -> 44 hints; 12 further widths -> 0 hints each
unsent        []
```

`verdict: "done"` on the first call, no repair and no second `get`. Both denominators reproduce the
Footer, Hero, Login and Navbar runs exactly — 66 edge rows on `/about-us` and 70 on `/team` for one
54-node design, and 44 hints at 1440 on `/team`.

## What I would fix first

1. **I1.** A design node drawn as a component instance of a 32x32 icon cannot seat on the `<svg>` that
   measures 32x32, because the `<svg>` scores `extent: 0` and its own children score 1.0595. Every
   design system in this file states its icons that way, and every modern page renders them as
   inline SVG, so this is not four nodes of one section — it is the whole icon channel. It is also
   the cheapest of these to test: the `<svg>` already wins on geometry, so whatever `extent`
   measures, an element whose ink its children draw should inherit theirs rather than score zero.
2. **I2.** A cover that takes two design nodes onto one page element, when the page renders both and
   paints them differently, costs two departures that no page change can close, and reads the outer
   node's stroke on the inner node's border. The losing margin was 0.1016 out of 3.61 — the two
   candidates are nearly tied, and the design states two nodes, so the assignment has every reason to
   take both rather than stack them.
3. **I3.** A frame whose `accounted` is empty on a fresh read, in both call shapes, is the one answer
   a reader is told to start from being silent about half of a responsive design. The documented
   reasons for emptiness are both ruled out in the answer itself.
4. **I5.** `measured` on a pinned check answered with the widths another browser page sampled. Of the
   seven, this is the one most likely to be a one-line bug and the one that most quietly corrupts a
   record, because `measured` is what every one of these documents quotes to say which widths the
   numbers cover.

## The calls, in order

1. `git rev-parse HEAD` answered **d515b5bc5e4ab4c314efc8a547e645e57cc0ae79** on
   `feat/the-features-grid-is-built-from-its-design`, clean; `pnpm install` in the fresh worktree.
2. `TURBO_CONCURRENCY=70% pnpm exec turbo run dev --filter=design-playground-example -- --port 3071`;
   `node node_modules/@conciv/cli/dist/bin.js auth link http://localhost:3071/features --json` from
   the host directory; a Playwright persistent profile at `/tmp/features-run/profile` holding two
   pages at 1440x1000 and 375x900. Authorised first time. **The two tabs came back from `list_tabs`
   in the reverse of the order they were opened, again**, so `innerWidth` was read in each before
   either was trusted: `tab_d429677c…` is 375 and `tab_3554e1b4…` is 1440.
3. **Seven Figma MCP calls**: `create_session`, `get_metadata` on the page `90:2102` to find the
   frames, then `get_metadata`, `get_design_context` and `get_variable_defs` for each of the two
   frames. Two screenshots came back with the design contexts and were used as the visual target.
4. The six answers written verbatim to `/tmp/features-run/doc/` and their lengths taken
   (`4092, 12871, 2170, 4004, 13222, 2148`); every later program rebuilt them as `String.raw`
   literals and refused to call anything unless the six lengths matched.
5. `external_design_get` with both URLs and the six answers as `document`, against an empty
   `/features` → `accounted: 30` all `unchecked`, `unpaired: 0`, `served.designSource` the MCP, four
   `unread` entries; plus `from: 'stated'` for both frames (34 each, `unevaluable: []`).
   `external_design_components({limit: 30})` before any component was written.
6. The four icon exports fetched to `/tmp` with `curl -L`, compared path for path against Lucide's
   geometry, and deleted. Nothing was written to `public/`.
7. Build; `external_design_get({repair: true})` and `external_design_check` per region, from the tab
   at that region's own width, across revisions 391–398.
8. `from: 'edges'`, `from: 'ballots'`, `from: 'culled'`, `from: 'observations'`, `from: 'findings'`
   and `from: 'unexplained'` for I1–I7, counted by key presence and with `unevaluable` checked empty
   on every one.
9. Two counterfactuals, each run rather than assumed: `xl:justify-start` on the footer note (P1,
   kept — the `flow` departure closed at revision 393); and a `size-8` wrapper span around each icon
   (I1, reverted — the same three nodes stayed `orphan` and the score returned to its old digit).
10. The two controls: `external_tanstack_navigate` to `/about-us`, `external_design_get` and
    `from: 'edges'` on `2683:1097`, then the same for `/team`, then back to `/features`.
11. `page_screenshot` at both widths, and a headless Playwright pass at 375, 1024, 1279, 1280 and
    1440 that took the geometry table above and confirmed the red outlines in the screenshots are the
    plugin's pairing overlay and not the page: `getComputedStyle(svg).outline` reads
    `oklab(0.708 0 0 / 0.5) none 3px` — `none` — at every one of the five widths.
