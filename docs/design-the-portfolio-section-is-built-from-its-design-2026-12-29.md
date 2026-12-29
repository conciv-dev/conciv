# The portfolio section is built from its design

Thirteenth acceptance run of the design-pairing instrument, and the second sample on the commit range
the twelfth run measured. The twelfth run read **1 instrument / 10 page** on a section never built
before, down from 13 over twelve runs; one run is one sample, so this run is the independent second
sample, on a different never-built section. The page is `/portfolio` in
`apps/examples/design-playground`, built from Figma `OeGlUQ32uOTCQS1uxqMzTL`, page **Portfolio**
(`90:2106`), component set **"Portfolio 01"** (`2671:616`), frames `2671:615` (Device=Desktop,
Mode=Light, 1440x1320) and `2671:614` (Device=Mobile, Mode=Light, 375x1764), both passed to
`external_design_get` in one array.

**The four numbers, up front.**

1. **The negative control stays at 0 of 54 paired.** 66 `fom-dom` edges on `/about-us`, every one
   `orphan`, `unevaluable: []`, `accounted` 54 of 54 `unmatched`, `verdict: "unsettled"`.
2. **The positive control stays at 54 of 54.** 70 edges on `/team`, every one `matched`,
   `unevaluable: []`, `verdict: "done"` on the first call, 44 hints at 1440.
3. **`external_design_check` reported a GOSPA score on every run.** Seven checks in this run, seven
   `quality.score` values: `0.9814492092564492` four times on the desktop region at revision 911 and
   `0.9814532958292226` three times on it at revision 940, `0.975938030126229` three times on the
   mobile region at revision 912. (Ten check calls, seven distinct `(region, revision)` pairs.)
4. **"Instrument or page?" reads 1 / 9 this run** — one instrument defect, nine findings about the
   page, the design or the project. The twelfth run's single standing instrument defect (the icon
   `extent` handicap) **did not arise at all**: this section states no icon.

One `get_metadata` on the page id found the frames. The page holds one component set and one
annotation frame. **Taken:** `2671:615` and `2671:614` of "Portfolio 01". **Skipped:** `2671:613`
(Device=Mobile, Mode=Dark) and `2671:612` (Device=Desktop, Mode=Dark) of the same set, out of scope
because the playground renders the light theme; and the 3830x74 frame named `.` (`2711:168`, holding
"Clean Portfolio Grid" and its one-sentence description), which is a caption and not a design.
Unlike "Services 02" in the twelfth run (P10), this set has all four variants.

Measured against **ed6a1e81f8**
(`feat(design-playground): the portfolio section is built from its design`), whose merge base with
`origin/main` is **153ee94b0c**. Every number below was read off a live call against
`http://localhost:3051/portfolio`, in two headless authorised pages at 1440x1000 and 375x900, except
where it says Playwright, which means a separate headless browser.

**Which door answered.** `served` read
`{readerFormat: 2, readerStatus: "current", designSource: "the Figma MCP the agent holds", age: 0, read: "fresh"}`
on **every design call of this run that carried a `document`** — one entry per frame on the two-frame
`external_design_get`s, one entry on each `external_design_check`, one on each
`external_design_query({from: 'stated'})`. Nothing answered `the Figma REST API` except the two
controls, which pass `document: null` by design and therefore read the REST door; their `served` reads
`{readerFormat: 1, readerStatus: "older", designSource: "the Figma REST API", age: 76802526 / 76809745, read: "stored"}`.
Their counts and this run's are not comparable and are not compared.

**How the document was handed back.** Six MCP answers — `get_metadata`, `get_design_context` and
`get_variable_defs` for each of the two frames — written into every `execute_typescript` program as
string literals and passed whole as `document`. Their lengths on disk were
`[4423, 16661, 1222, 4419, 16555, 1200]` bytes; inside the sandbox they measure
`[4421, 16659, 1222, 4417, 16553, 1200]` UTF-16 units (each `get_design_context` and each
`get_metadata` holds one `’`, 3 bytes and 1 unit) and djb2-hash to
`[1062432752, 3772029964, 3906511315, 413337250, 3667349409, 3331525747]`. **Every program recomputed
both the lengths and the hashes and refused to make a single design call unless all twelve numbers
matched the ones taken off disk.** All four programs passed on the first attempt. Four mechanical
notes:

- **The twelfth run's `String.raw` + placeholder recipe carried this design unchanged.** The two
  `get_design_context` answers hold **24 backticks, 8 `${` and 404 `\/` sequences** between them;
  writing each backtick as `@@T@@` and each `${` as `@@S@@` inside a `String.raw` literal and
  restoring them with `.split().join()` kept all three properties, and the hash guard confirmed it.
- **The sandbox has no way to fetch the document instead.** `Object.getOwnPropertyNames(globalThis)`
  answers **224** names here (the twelfth run measured 56 — a difference in the sandbox, not in this
  plugin), and not one is `fetch`, `XMLHttpRequest`, `atob`, `Buffer` or `TextDecoder`. The only
  network-shaped names are `ArrayBuffer`, `SharedArrayBuffer` and two `external_*` capabilities.
  Serving the six answers from `public/` and fetching them in the program was weighed and is not
  available; the literals are the only path.
- **The document is passed per region where that is enough.** The refutation program of I1 below
  passed only the three desktop answers (22 302 units) for a desktop-region check, and
  `served.designSource` still read `the Figma MCP the agent holds` for `2671:615`. Passing one frame
  changes the sampled widths (`measured` went from `[375, 1440, …]` to `[1440, 380, …]`), so it is
  right for a probe and wrong for a settled measurement.
- **`external_page_eval` is not on this path** and was used only to read `innerWidth` and one
  `className` when telling the two tabs apart. Every geometry number below was taken with Playwright.

## Instrument or page?

**10 findings. 1 is the instrument talking about itself; 9 are about the design, the page or the
project.**

|                                                | FAQ (#1812) | Testimonials | Bento   | Footer | Hero    | Login   | Navbar | Features | Services | this run    |
| ---------------------------------------------- | ----------- | ------------ | ------- | ------ | ------- | ------- | ------ | -------- | -------- | ----------- |
| findings, instrument / page                    | 13 / 8      | 11 / 10      | 8 / 10  | 8 / 11 | 7 / 13  | 8 / 12  | 9 / 8  | 7 / 9    | 1 / 10   | **1 / 9**   |
| page faults the instrument found and I closed  | 0           | 3            | 4       | 2      | 4       | 3       | 1      | 1        | 2        | **0**       |
| departures at the end, desktop + mobile        | 1           | 1            | 73      | 0      | 2 + 0   | 0 + 1   | 1 + 0  | 4 + 0    | 3 + 4    | **0 + 0**   |
| hints at an evidential width, at the end       | 0           | 40 + 40      | 40 + 40 | 0 + 0  | 67 + 56 | 8 + 14  | 12 + 0 | 31 + 0   | 23 + 23  | **51 + 52** |
| `unserved` / `unanswered` on the final `get`   | 24 / 2      | 8 / 2        | 0 / 0   | 0 / 0  | 0 / 0   | 0 / 0   | 0 / 0  | 2 / 0    | 0 / 0    | **0 / 0**   |
| widths or heights written to close a departure | 0           | 0            | 0       | 0      | 0       | 0       | 0      | 0        | 0        | **0**       |
| design nodes seated, desktop / mobile          | —           | —            | —       | —      | 120/110 | 14 / 22 | 17 / 3 | 31 / 30  | 30 / 29  | **43 / 43** |
| binary files added to `public/`                | 0           | 0            | 0       | 0      | 0       | 0       | 0      | 0        | 0        | **4**       |

Each frame of this design has **43** nodes by `from: 'stated'`, `unevaluable: []`. **Both frames seat
43 of 43**, `missed: 0`, `invented: 0`, `unpaired: 0`, and `from: 'edges'` at each frame's own
revision answers **43 of 43 `matched`, 0 `orphan`, `unevaluable: []`**. This is the first run of the
thirteen in which both frames seat every node they state and both regions answer `done` on the first
check.

**The seats were checked by content, not by score.** `quality.score` does not tell a right seat from
a wrong one — over 39 labelled seats on six frames the frame with the most wrong seats scored the
second-highest of the six, and an irrelevant wrapper that moved no seat moved the score from 0.9348
to 0.7894 (`docs/design-the-remaining-families-are-labelled-2026-12-29.md`). So twelve seats per
frame were read off `from: 'edges'` and matched against the element each names:

```
2671:615  root            -> /S0QHjA/dJ-rng                        0.9914
2609:982  banner          -> …/dJ-rng/L6qUPw                       0.9915
2785:1703 headline text   -> …/YV2OKA/S5CwvA                       0.99995
2682:18810 Badge          -> …/EFeDEQ/yvRjUw                       0.9779
2609:1019 image frame 1   -> …/LVoaPA/uHFEmA                       0.9907
2609:1020 image 62        -> …/uHFEmA/n7N_QQ   (the <img>)         0.9906
2609:1022 "FlowBank"      -> …/290bjw/0TsPqA                       0.99999
2609:1272 Badge           -> …@UX Research                         0.9678
2609:1289 Badge           -> …@Interface Design                    0.9667
2609:1017 row 1           -> …/FYRDwA/OnolPw                       0.9915
2609:1044 row 2           -> …/FYRDwA/OnolPw#1                     0.9904
2609:1055 card 4          -> …/OnolPw#1/LVoaPA#1                   0.9918
```

and the same twelve on the mobile frame (`2671:614`, `2663:135`, `2785:1701`, `2682:18831`,
`3102:6111`, `3102:6112`, `3102:6114`, `3102:6116`, `3102:6117`, `3102:6118`, …), each landing on the
element whose text or role it names. The badge seats carry the tag text in the DOM key, so a swapped
pair would be visible; none is swapped.

## Verdict, GOSPA and intervals at both widths

Final `external_design_check`, one region each, each paired from the tab at that region's own width,
with the full six-answer `document` on every call:

```
2671:615  Device=Desktop, Mode=Light                   verdict "done"
  served   {readerFormat: 2, readerStatus: "current",
            designSource: "the Figma MCP the agent holds", age: 0, read: "fresh"}
  pairing  {read: "stored", revision: "911", age: 8089 … 540444}
  quality  {score: 0.9814492092564492, distance: 0.7976840019726863, nodes: 43,
            seated: 43, kept: 43, localisation: 0.7976840019726863,
            missed: 0, invented: 0, fit: 0.9814492092564492, decided: 0.5884750342585491}
  departures 0
  tentative 0   lost []   unpaired []   unexpressible []
  addressed 8      [2609:1289, 2661:656, 2661:666, 2661:676, each twice]
  unexplained 4    largest [2609:1046, 208680 px weighed, 85114 differing]
  measured [375, 1440, 520, 694, 758, 895, 1151, 1693]
  unserved []   transportCut []
  unsent [{readings 10/7}, {readings.seen 51/40}]
  pixels.pairs 37

2671:614  Device=Mobile, Mode=Light                    verdict "done"
  served   {readerFormat: 2, readerStatus: "current",
            designSource: "the Figma MCP the agent holds", age: 0, read: "fresh"}
  pairing  {read: "stored", revision: "912", age: 16891 … 556360}
  quality  {score: 0.975938030126229, distance: 1.0346647045721493, nodes: 43,
            seated: 43, kept: 43, localisation: 1.0346647045721493,
            missed: 0, invented: 0, fit: 0.975938030126229, decided: 0.5728592776929355}
  departures 0
  tentative 0   lost []   unpaired []   unexpressible []
  addressed 8      [3102:6117, 3102:6125, 3102:6134, 3102:6142, each twice]
  unexplained 4    largest [3102:6119, 51320 differing]
  measured [375, 1440, 520, 694, 758, 895, 1151, 1693]
  unserved []   transportCut []
  unsent [{readings 11/8}, {readings.seen 52/40}]
  pixels.pairs 36
```

`intervals` on the final two-frame `external_design_get` (`limit: 200`):

```
from the 1440 tab, both frames passed
  width 1440  hints 51  {flow: 30, escape: 13, growth:  8}   unevaluable 0
  width  375  hints 52  {flow: 30, escape: 13, growth:  9}   unevaluable 0
  widths 520, 694, 758, 895, 1151, 1693           unevaluable 1 each, hints 0
```

Six widths answer `unevaluable`, which is correct and is not a finding: two frames are evidence at
two widths, not across the band between them or past either end. (The verbatim `unevaluable` sentence
was not read back this run; the twelfth run quotes it.)

**What the 51 hints are, and why none of them is a departure.** `from: 'findings'` at revision 911:
**39 `honoured`, 12 `advisory`, 0 `violated`**.

- **30 `flow`, all `honoured`.** Every paired auto-layout node's axis, wrap, align and justify agree,
  at both widths. That includes the three places where the design's two frames disagree with each
  other and the page has to answer both — the card row (`items-start justify-center` at 375,
  `items-center justify-start` at 1440), the headline wrapper (`justify-center` at 375, start at 1440) and the column stack. This is the Services run's P1 found before it could become a departure.
- **9 `escape` `honoured`, one per badge** (`2682:18810` and the eight tags): "the design states
  `#e5e7eb` for border-color and the page renders `oklch(0.922 0 0)`, which is the same colour with…".
- **4 `escape` `advisory`, one per card wrapper** (`2609:1018`, `1028`, `1045`, `1055`), all
  `border-radius`: "the design states border-radius off `--radius`, the nearest token the project has,
  so no token of the project names it". Both sides read `nothing-nameable`, so it declines rather than
  departs (P5 below).
- **8 `growth` `advisory`, one per image node per axis** (`2609:1020`, `1030`, `1047`, `1057` ×
  width and height), every one `discriminates: false`: "the length the design fixes is the length its
  parent's layout leaves a width that fills what its parent leaves it … this reading tells them apart
  nowhere: it is reported and is no departure, and nothing here asks a page to transcribe that length
  onto a child of a parent already that long". That is the instrument stating, in its own words, that
  the aspect-ratio frame below is the right answer and a written 564 or 370 would not be.

**Reproducibility.** Two consecutive checks of each region, the second pinned, with nothing between
them, answer byte-identical `verdict`, `revision`, `read`, `score`, `distance`, `seated`, `nodes`,
`missed`, `invented`, `departures`, `measured`, `pixels.pairs` **and `unexplained`** — on the desktop
region and on the mobile one, and a third pinned check of the desktop region at revision 940 repeats
its own triple exactly. The eleventh run's I5 does not reproduce. The one answer that did move
between two reads of one revision is I1 below.

## What was built

`/portfolio` renders one `<main>` holding one `<section>`: a centred `Badge`, one headline, and four
project cards — a photograph in a rounded frame, the client's name, two outline tags — laid out as a
single column at 375 and as two rows of two at 1440. One file,
`apps/examples/design-playground/src/routes/portfolio.tsx`, 92 lines, plus four binaries.

**The four binaries, and why each is needed.** The design states four `rounded-rectangle` image fills,
one per card, and no icon and no vector anywhere. `get_design_context` returns one asset URL per fill;
each was fetched with `curl -sL` and copied into `public/portfolio/`:

| file in `public/portfolio/` | bytes     | pixels    | sha256 (first 8) | the design's own asset | named in the desktop frame | named in the mobile frame |
| --------------------------- | --------- | --------- | ---------------- | ---------------------- | -------------------------- | ------------------------- |
| `flowbank.png`              | 1 481 776 | 840x1200  | `a318d11c`       | `9f19b85c70fd12a9.png` | `image 62`                 | `image 63`                |
| `academy.png`               | 2 601 755 | 2048x1581 | `65a45c01`       | `d7cc2b9b880cbc9f.png` | `image 63`                 | `image 64`                |
| `genome.png`                | 466 139   | 1024x597  | `3b28f774`       | `eecaf9993c433ab6.png` | `image 65`                 | `image 65`                |
| `hotto.png`                 | 827 215   | 1024x768  | `99cd1709`       | `dde02f4d2dde7e5e.png` | `image 72`                 | `image 72`                |

**5 376 885 bytes in all.** No asset was edited, resized, re-encoded or substituted, and no image the
design does not state was added. The existing `public/hero` precedent is 25–30 KB JPEGs; these four
are the PNGs the design holds, and shrinking them would be editing an asset the design states (P1
records the one place that costs something).

Reused rather than rebuilt: `Badge` with `variant="outline"` at `gap-1.5 px-3 py-1 text-sm
font-normal`, which is the design's 6 / 12 / 4 / 14 / 20 exactly, as `services.tsx:60` and
`features.tsx:52` already write it. `external_design_components({limit: 30})` was called before any
component was written; it answered `total: 82` with 30 `kit`-tier rows shown and no `app`-tier row in
the first 30 — `SKILL.md`'s own warning that "the `kit` tier lists before the `app` tier, so a small
`limit` hides the project's own components" — so the project's `Badge` was found by reading
`services.tsx` instead. Nothing was added to any `ui-kit-*` package and no new component was created.

**No width and no height is written in any class, bracket or `calc`.** A scan of the file for `w-[`,
`h-[`, `size-[`, `max-w-[`, `min-w-[`, `basis-[` and `calc(` returns nothing. The numbers in the file
are:

- `aspect-[343/262] xl:aspect-[564/370]` on the image frame. This is the design's own ratio at each
  width, not a length: at 375 the column is 343 wide and the frame comes to **262** exactly, at 1440
  it is 564 wide and comes to **370** exactly, and between and past those widths it grows with its
  column rather than standing at a number. `bento.tsx:20` already writes exactly this idiom
  (`aspect-[343/240] lg:aspect-[368/270]`). This is also what the eight `growth` readings above say
  the page should do.
- `rounded-[12px]` — the design's `radius/radius-12`, for which the project has no token
  (`--radius-lg` is 10px and `--radius-xl` is 14px); `faq.tsx:48`, `features.tsx:17` and
  `services.tsx:18` already write it this way (P5).
- `tracking-[-1px]` on the headline and the card titles — the design's `font/letter spacing/regular`,
  as `team.tsx:106`, `faq.tsx:70` and `services.tsx:19` write it.
- `min-w-px` on the one `flex-1` node, which is the design context's own class on every such node.

Every place the design fixes a layout dimension is a relationship instead:

- the banner is `px-4 py-8 xl:p-20`, which is the design's 16/32 at mobile and 80 at desktop, and
  `gap-8 xl:gap-12` is its 32 and 48;
- the header and the grid wrapper take `xl:px-16`, which is the design's 0 at mobile and 64 at desktop;
- the two cards of a row are `w-full` inside a `flex-col` at mobile and `xl:min-w-px xl:flex-1` inside
  a row of `gap-6` at desktop, so at 1440 each comes to (1152 − 24) ÷ 2 = **564**, which is the width
  the design draws on every card. Nothing is written down, and the page measures 564 on all four;
- the row gap is `gap-6` and the gap between rows `gap-6 xl:gap-8` — the design's 24 everywhere at
  mobile, and 24 within a row and 32 between rows at desktop;
- the rows are `items-start justify-center` at mobile and `xl:flex-row xl:items-center
  xl:justify-start` at desktop, which is the design's two arrangements, and which the 30 `flow`
  readings confirm node by node;
- **the desktop headline reaches the design's two drawn lines through `xl:text-balance`, not through
  its 620px box.** The design fixes `2785:1703` at `w-[620px]` to force "How we transformed a small /
  business's online presence"; the page lets the `<h1>` fill its 1152 and balances, and the browser
  lands on the same two lines with the same break and the same centre (design box 410…1030, centre
  720; page box 144…1296, centre 720; both 96 tall). `bento.tsx:145` and `faq.tsx:69` already use
  `text-balance` for a headline. At 375 the page does **not** balance — the design wraps its three
  lines greedily there, and `text-balance` broke them differently, so the class is `xl:` only (the one
  page fault this run found and closed, found by comparing screenshots rather than by the instrument).

Measured against the frames, at the end, by Playwright at 1440x1000 and 375x900:

|               | design @1440      | page @1440                | design @375      | page @375                 |
| ------------- | ----------------- | ------------------------- | ---------------- | ------------------------- |
| root          | 1440x1320 @0,0    | 1440x**1326** @0,0        | 375x1764 @0,0    | 375x**1774** @0,0         |
| header group  | 1280x140 @80,80   | 1280x**142** @80,80       | 343x152 @16,32   | 343x**154** @16,32        |
| badge         | 77x28 @681.5,80   | **79x30** @680.5,80       | 77x28 @149,32    | **79x30** @148,32         |
| headline      | 620x96 @410,124   | **1152**x96 @144,**126**  | 343x108 @16,76   | 343x108 @16,**78**        |
| grid wrapper  | 1280x972 @80,268  | 1280x**976** @80,**270**  | 343x1516 @16,216 | 343x**1524** @16,**218**  |
| row 1         | 1152x470 @144,268 | 1152x**472** @144,**270** | 343x744 @16,216  | 343x**748** @16,**218**   |
| row 2         | 1152x470 @144,770 | 1152x**472** @144,**774** | 343x748 @16,984  | 343x**752** @16,**990**   |
| card 1        | 564x466 @144,270  | 564x**468** @144,**272**  | 343x358 @16,216  | 343x**360** @16,**218**   |
| card 2        | 564x470 @732,268  | 564x**472** @732,**270**  | 343x362 @16,598  | 343x**364** @16,**602**   |
| image frame 1 | 564x370 @144,270  | 564x370 @144,**272**      | 343x262 @16,216  | 343x262 @16,**218**       |
| image frame 4 | 564x370 @732,770  | 564x370 @732,**774**      | 343x262 @16,1374 | 343x262 @16,**1378**      |
| title 1       | 100x32 @144,664   | **99**x32 @144,**666**    | 100x32 @16,502   | **99**x32 @16,**504**     |
| title 2       | 129x32 @732,662   | **127.5**x32 @732,**664** | 129x32 @16,884   | **127.5**x32 @16,**888**  |
| tag row 1     | 243x28 @144,708   | **246.4x30** @144,**710** | 243x28 @16,546   | **246.4x30** @16,**548**  |
| tag row 4     | 305x28 @732,1214  | **307.7x30** @732,1216    | 305x28 @16,1710  | **307.7x30** @16,**1712** |

Every box the design states is matched to within the 1px-a-side the CSS border box adds (P3), the
sub-pixel the webfont costs (P4), and the one place the page reaches the design's lines another way
(the headline, above). **All eight image frames are exact at both widths** — 564x370 and 343x262 — on
a page that writes neither number.

`scrollWidth` equals `clientWidth` at 375, 1024, 1279, 1280 and 1440, so nothing overflows at any
width either side of the breakpoint, and the layout flips at exactly 1280, checked at 1279 (column,
`justify-content: center`, banner `32px 16px`, gap 32, `aspect-ratio: 343 / 262`, `font-size: 30px`,
`text-wrap: wrap`) and 1280 (row, `justify-content: flex-start`, `align-items: center`, banner `80px`,
gap 48, `aspect-ratio: 564 / 370`, `font-size: 48px`, `text-wrap: balance`).

**No colour token was added, renamed or invented, and no hex, `color-mix()` or local custom property
was written.** What the design's colours bind to: `Outline/Background` and `background` `#ffffff` are
`--background` (`oklch(1 0 0)`, exact); `Outline/Content` and `foreground` `#030712` are `--foreground`
(`oklch(0.1296 0.0274 261.69)`, exact); `Outline/Border` `#e5e7eb` is `--border` (`oklch(0.922 0 0)`),
which the check answers **`honoured`** on all nine badges (P7). This design states no accent palette,
so the twelfth run's P2 (`orange-400` at 3.89 ΔE2000) has nothing to arise on here.

## Instrument — 1

### I1. A check answered `pixels.pairs: 0`, `unexplained: 0` and every finding `saw: "unread"` for a revision that, read again with nothing edited, answers 37 pixel pairs, 4 unexplained regions and a full `saw` tally — and the first answer named no outstanding work. New.

The first `external_design_check` of revision 911 (desktop) and 912 (mobile), made in the same program
as the `external_design_get` that settled them, answered:

```
desktop 2671:615  verdict "done"  score 0.9814492092564492  departures 0
                  pixels.pairs 0   unexplained 0
                  unserved []  transportCut []  unsent [readings 10/7, readings.seen 51/40]
mobile  2671:614  verdict "done"  score 0.975938030126229   departures 0
                  pixels.pairs 0   unexplained 0
```

and `external_design_query({from: 'findings', revision: '911'})` immediately afterwards read **51 of
51 rows with `saw: "unread"` and `pictured: "unread"`**, `pageDigest`, `designDigest` and
`differenceDigest` all `null`, and `from: 'assets'` answered **`total: 0` for the whole route**.

Four checks later, at the same two revisions, on a page nothing had edited and with
`pairing.read: "stored"` on every call:

```
desktop 2671:615  revision 911  pixels.pairs 37  unexplained 4
mobile  2671:614  revision 912  pixels.pairs 36  unexplained 4
findings, revision 911   saw {nothing: 13, unweighed: 9, undistinguished: 29}
                         pictured {crops: 42, sides: 9}
findings, revision 912   saw {differences: 1, nothing: 11, unweighed: 10, undistinguished: 30}
assets, route /portfolio total 126, of which 50 under revision 911
unexplained, revision 911
  2609:1046  208680 px weighed, 85114 differing  "the two crops of this node agree better 5 across
             and 1 down than where each sits, so what it draws is intact and displaced rather than
             wrong…"
  2609:1056  208680 px weighed, 68864 differing
  2609:1029  208680 px weighed, 66426 differing
  2609:1019  208680 px weighed, 37275 differing
```

So the pixel pass for a revision lands **after** a check of that revision has already answered, and
the earlier answer reports the absence of the measurement as a measurement: `unexplained: 0` reads as
"no region differed beyond what chance explains" when four regions had simply not been weighed, the
largest of them differing in **85 114 of 208 680** pixels. Nothing in the first answer says so —
`pending: []`, `unserved: []`, `transportCut: []`, and `unsent` names only `readings` and
`readings.seen`, neither of which is `pixels` or `unexplained`.

**What would show this is not an instrument defect, and what each check answered:**

- _the page changed between the two reads._ It did not. No file was edited between them, every later
  check answered `pairing.read: "stored"` at the same `revision` (911 and 912), and the Playwright
  geometry taken before and after is identical to the tenth of a pixel.
- _the first answer said the work was outstanding._ It did not: `pending`, `unserved` and
  `transportCut` are all empty arrays on it, and `unsent`, which is the field that names a cut list
  with the route to the rest, names only `readings` and `readings.seen`. `pixels.pairs` and
  `unexplained` are plain `0`.
- _`limit: 40` cut the lists._ `unsent` names each list it cut and named neither of these; and a cut
  list is reported as cut, not as zero.
- _the verdict was wrong because of it._ It was not. `verdict: "done"` is defined as "the check
  compared the region, found no departures and every standing was matched", and all 51 hints were
  weighed and answered (39 `honoured`, 12 `advisory`) in the first answer too. **The verdict is the
  same before and after; only the two counts move.** This is a defect in two counts, not in the
  score and not in the verdict.
- _it is the documented repair or staleness behaviour._ It is not: both reads are `stored` at one
  revision, and a repair would have written a new one and said `repaired`.

**One reproduction attempt, which did not reproduce it, reported rather than hidden.** A later
program made a fresh desktop-only pairing (`external_design_get({repair: true})` → revision 940) and
checked it three times in a row. **The first of those three already answered `pixels.pairs: 37` and
`unexplained: 4`**, identical to the second and the third. So the trigger is not "the first check of
a freshly made pairing" on its own. The two differences between the case that showed it and the case
that did not are that the original `get` carried **two** frames and settled two pairings, and that a
check of the **other** region ran between the desktop `get` and the desktop read. Which of those
matters is not established here, and the window is plainly short — the original first check came
**8 089 ms** after its pairing and the one that did not reproduce came **7 962 ms** after its own.

**What I would do with it:** have the check say, in the answer, that the pixel pass for this revision
has not landed — a `pending` entry naming `pixels` and `unexplained`, which is the field that already
exists for exactly this and which was empty here — rather than let two counts read zero. That is a
change to one answer and gates nothing.

### Recorded, not filed

- **`accounted` is 39 rows per frame where `from: 'stated'` is 43.** The four missing rows per frame
  are the `rounded-rectangle` image nodes (`2609:1020`, `1030`, `1047`, `1057` and their mobile
  twins): their parent `Frame 187` is an `accounted` row of `role: "graphic"`, `units: 1`, and the
  fill below it is counted into that unit and not walked past. That is `accountedNodes` counting a
  graphic as one unit, which
  `docs/design-a-graphic-as-one-unit-is-refuted-2026-12-29.md` states in as many words, and the four
  nodes are seated all the same — `from: 'edges'` carries all 43 and matches all 43. The twelfth
  run's 30 = 30 was a design with no image fills. **Not a count that counts something other than its
  name.**
- **`overclaimed` is 59 rows over 59 distinct page elements, and that is what passing two responsive
  frames means.** Each row names one element and the two frames that seat a node on it
  (`2609:1016` and `3102:6108` on `…/af7s0Q/FYRDwA`, at 0.9911 and 0.9881), with the documented
  reason: "a page composed of several designs may be described twice over, so the answer names the
  contest rather than picking one of the designs and silencing the other". `SKILL.md` tells callers
  to pass every responsive frame in one array, so this is the instrument describing its own
  instruction, correctly. It is not every element (59 of 78 `accounted` rows), so it is not a
  restatement of "two frames were passed" either. **Checked before filing, and not filed.**
- **The eight `addressed` rows per region are not duplicates, and neither are the eight `growth`
  findings.** Each of the four second tags per frame appears in `addressed` twice and each of the
  four image nodes appears in `growth` twice; the `growth` pairs are one row for `width` and one for
  `height`, which `references/absences.md`'s "per paired node, per property, per width" accounts for
  exactly. **Checked before filing, and not filed.**
- **`quality.score` moved on a page nothing edited.** Revision 911 (two frames passed, `measured
  [375, 1440, 520, 694, 758, 895, 1151, 1693]`) scores `0.9814492092564492`; revision 940 (the same
  page, the same document for that frame, one frame passed, `measured [1440, 380, 520, …]`) scores
  `0.9814532958292226`. `SKILL.md` says a score that moves on an unedited page is a statement about
  what was measured, and the two `measured` lists differ, so it is. **Seventh record of the family.**
  No fix attempted and not counted above.
- **The six `unread` entries are honest statements about the MCP, not defects.** Three per frame:
  `{facts: [opacity, reflow, constraints, ink], how: "uncarried"}`, `{facts: [tokens], how:
  "uncarried"}` and `{facts: [sizing], how: "unspoken"}`. None carries an `instead`, which is
  correct: no further call closes them. The Features run's I7 did not appear.
- **The `declared` channel claimed 0 of 16**, every row `says: "unclaimed"`, as in the twelfth run and
  for the documented reason. Recorded rather than filed.
- **Pixel-evidence demotion was not refiled.** At revision 911, 13 findings read `saw: "nothing"` and
  29 `saw: "undistinguished"`; none of them is a departure here because none was `violated` in the
  first place, and no demotion claim is made.
- **No injected off-screen iframe appeared.** `document.querySelectorAll('iframe').length` is 0 at
  375, 1024, 1279, 1280 and 1440 in a headless browser. The widget's own launcher button is in the
  page at every width (the dev plugin injects it), is `position: fixed`, and moves no box in the
  table above.
- **The red boxes in a widget screenshot are the plugin's overlay, not the page.**
  `getComputedStyle(img).outline` reads `oklab(0.708 0 0 / 0.5) none 3px` — `none` — at all five
  widths.
- **`get_variable_defs` did not 403 on this file.** Both frames answered a full defs table (30 and 29
  entries).
- **The icon `extent` defect could not arise.** This design states no icon, no vector and no `<svg>`:
  its only graphics are four image fills, each of which seats on the page's `<img>` directly. The
  defect is neither confirmed nor refuted by this run.

## Page or design — 9

### P1. The design's image crops go beyond `object-cover` in three of the eight places, and the page does not follow them there. New, open; closing it means writing crop percentages.

Each design image fill carries a crop transform. Reading each one back as a rendered size and offset
against the box it sits in, and comparing with what `object-fit: cover` does in the same box:

| card       | frame   | box     | the design's crop         | cover in that box | the page writes           | difference                      |
| ---------- | ------- | ------- | ------------------------- | ----------------- | ------------------------- | ------------------------------- |
| FlowBank   | desktop | 564x370 | 564x803.5 at y −1.4       | 564x805.7         | `object-cover object-top` | none beyond rounding            |
| Academy.co | desktop | 564x370 | literally `object-cover`  | —                 | `object-cover`            | none                            |
| Genome     | desktop | 564x370 | 635.6x371 at x −30.0      | 634.7x370         | `object-cover`            | **~4.8px of horizontal offset** |
| Hotto      | desktop | 564x370 | 564x422.4 at y 0          | 564x423.3         | `object-cover object-top` | none beyond rounding            |
| FlowBank   | mobile  | 343x262 | 534.0x762.9 at −96, −6.9  | 343x490           | `object-cover object-top` | **1.557x tighter than cover**   |
| Academy.co | mobile  | 343x262 | 411.0x317.3 at −34, −27.6 | 343x264.8         | `object-cover`            | **1.198x tighter than cover**   |
| Genome     | mobile  | 343x262 | literally `object-cover`  | —                 | `object-cover`            | none                            |
| Hotto      | mobile  | 343x262 | literally `object-cover`  | —                 | `object-cover`            | none                            |

Five of the eight are plain cover and the page matches them; `object-top` is written where the design
pins the crop to the top edge. The three that differ would need a written `object-position`
percentage (Genome desktop) or a scale-and-offset transform inside the clipping frame (the two mobile
zooms) — numbers taken off one frame and written into the page, which is exactly what the brief and
the root `AGENTS.md` forbid, and which would be wrong at every width but the one they were read at.
**Left open and recorded with its numbers.** The instrument raises nothing for it: every `media` hint
the four image nodes produced was answered, and the four `unexplained` regions of revision 911 are
these crops and the border model together — the largest, `2609:1046` (Genome desktop), reads "the two
crops of this node agree better 5 across and 1 down than where each sits, so what it draws is intact
and displaced rather than wrong", which is the 4.8px above, seen.

### P2. The two frames give the same four image bytes four different layer names. Design finding.

`get_design_context` returns the same asset hash for the two frames' corresponding fills, so the
bytes are identical; the names are not:

```
9f19b85c70fd12a9.png   desktop "image 62"   mobile "image 63"
d7cc2b9b880cbc9f.png   desktop "image 63"   mobile "image 64"
eecaf9993c433ab6.png   desktop "image 65"   mobile "image 65"
dde02f4d2dde7e5e.png   desktop "image 72"   mobile "image 72"
```

So "image 63" means the FlowBank photograph in one frame and the Academy.co photograph in the other.
Measured by hash, not by eye: the four files downloaded from the desktop frame's URLs and the four
from the mobile frame's URLs are byte-identical in pairs. It costs nothing here, because the pairing
reads the fill and not the name, but a human reading the two frames side by side is being lied to by
two of the four labels. Worth taking to the design.

### P3. Figma's inside stroke and the CSS border box differ by one pixel a side, and this run leaves it open. Standing from the Navbar run's P3 and P4, the Features run's P2 and the Services run's P3.

Every bordered element is 2px larger than the design states, and every container above it carries the
sum:

| element      | design  | page    | cause                         |
| ------------ | ------- | ------- | ----------------------------- |
| badge        | 28      | 30      | 1px border a side             |
| each tag     | 28      | 30      | 1px border a side             |
| header group | 140     | 142     | the badge                     |
| each tag row | 28      | 30      | its tags                      |
| each card    | 358…470 | 360…472 | its tag row                   |
| each row     | 470/744 | 472/748 | its cards                     |
| root @1440   | 1320    | 1326    | the badge + the two tag rows  |
| root @375    | 1764    | 1774    | the badge + the four tag rows |

The Navbar run closed its version with `inset-ring-1 inset-ring-border` at the cost of its I3 (a
`stroke` departure reading `observed: "0px"` on every element that uses it). **This run does not
adopt it, for the same reason the Features and Services runs did not:** the design context's own word
for these borders is `border border-[var(--border,#e5e7eb)] border-solid`, the project's own `Badge`
writes `border`, and converting nine badges would trade nine exact strokes for nine departures of a
defect another record already carries. _Reasoned from the Navbar run's measurement, not re-measured
here._

### P4. The webfont's metrics against Figma's cost under two pixels per run of text. Open and not closable.

"FlowBank" is 99 against a stated 100; "Academy.co" 127.5 against 129; "Genome" 91 against 92;
"Hotto" 58.3 against 60; each tag row is 2.7 to 3.4 wider than stated, which is its two badges' 4px of
border less about a pixel of glyph. The design's `get_design_context` names the face `Google_Sans` and
the page loads Google Sans 400/500/600 from Google Fonts. Nothing to fix; writing a width to close it
is exactly what the brief forbids.

### P5. `radius/radius-12` is 12px and the card wrapper's radius is 16px; the project has no token for either. Project finding, open; the 12 is standing and the 16 is new.

`--radius-lg` is 10px and `--radius-xl` is 14px, so the image frame writes `rounded-[12px]`, as
`faq.tsx:48`, `features.tsx:17` and `services.tsx:18` already do. `radius/radius-999` maps to
`rounded-full` exactly, which is what `Badge` writes.

The new half is the card wrapper's `rounded-[16px]` (`2609:1018`, `1028`, `1045`, `1055` and their
mobile twins). **The page writes no radius there and that is deliberate:** those four nodes have no
fill, no border and no clip, so a radius on them draws nothing at any width, and the check agrees —
each raises one `escape` `advisory`, `border-radius`, both sides `nothing-nameable`: "the design
states border-radius off `--radius`, the nearest token the project has, so no token of the project
names it". A third bracket radius in the file would be dead style. **Measured, then left out.**

### P6. The first card's metadata gap is 12 and the other three are 16, on both frames. Design inconsistency, reproduced rather than tidied.

`2609:1021` is `gap-[var(--padding/12px,12px)]` while `2609:1037`, `2609:1048` and `2609:1058` are
`gap-[16px]`, and the mobile frame repeats the same split (`3102:6113` at 12; `6121`, `6130`, `6138`
at 16). It is drawn, not inferred: the design's own card 1 is 466 tall where cards 2–4 are 470, and
the desktop row is `items-center` so card 1 sits 2px lower. The page carries the split (`gap-3` on the
first card, `gap-4` on the rest), measures 468 against 472 and sits 2px lower, and the 30 `flow`
readings and the geometry table both agree. **Reproducing a design's inconsistency is not the same as
endorsing it** — this one is almost certainly a slip, and it is cheap for the design to fix and cheap
for the page to follow.

### P7. `#e5e7eb` and `--border` are near but not equal, and the instrument answers `honoured`. Project finding, closed for this run.

| design states              | project token | project value      | the check says |
| -------------------------- | ------------- | ------------------ | -------------- |
| `Outline/Border` `#e5e7eb` | `--border`    | `oklch(0.922 0 0)` | `honoured` ×9  |

The Login run's P10, the Navbar run's P5 and the Features and Services runs' P7–P8 recorded this pair
as inside the reader's tolerance because no departure was written for it. This run reads the finding
itself rather than its absence: all nine badges carry an `escape` with `verdict: "honoured"` and the
words "the design states `#e5e7eb` for border-color and the page renders `oklch(0.922 0 0)`, which is
the same colour with…". **Measured, not inferred from silence.**

### P8. The design gives two widths; between 376 and 1279 the page is one full-width column whose photograph grows with it. Open by construction.

At 1024 the single column is 992 wide and each image frame is 992x757.7; at 1279 it is 1247 wide and
1247x952.5. Neither frame is evidence anywhere in that band — every interval the sampler put there
(520, 694, 758, 895, 1151) answers `unevaluable`, and so does 1693 past the wide end — so the
instrument never weighs it, in either direction. Capping the column would mean a `max-w-[…]`, which is
a width; a third set of classes between the two the design draws would be a layout the designer never
drew. `xl` (1280) was chosen as the flip for the same reason the Services run chose it: the desktop
frame needs 2 × 564 + 24 of content plus the wrapper's 128 and the banner's 160 = **1440**, so 1440 is
the only width at which the desktop frame is exact, and 1280 is the nearest standard breakpoint below
it at which nothing overflows (`scrollWidth` 1280 = `clientWidth`, each column 484). **This is not a
defect in anything; it is the shape of the evidence, and it is the one thing on this list a third
frame would close.**

### P9. The dev server served a stale transform of an edited route file: neither the SSR HTML nor a live HMR-connected page ever saw the edit, and only a server restart did. Project finding, new, measured three times.

This is the finding that nearly cost the run, because every `external_design_check` reads the live
page and the live page was not the page on disk.

```
edit 1  Edit tool, portfolio.tsx: FRAME gains `relative`, the <img> gains `absolute inset-0`
        curl of the SSR HTML:              old classes
        touch(1) + 3s, curl again:         old classes
        fresh headless page, networkidle:  old classes, and getComputedStyle agrees
edit 2  sed, rounded-[12px] -> rounded-[13px], 6s
        curl of the SSR HTML:              rounded-[12px]
        sed back, 6s, curl:                rounded-[12px]
edit 3  the same two sed edits with a page held open across them, 6s apart
        the open page's className before / during / after: identical, all three reads
restart kill the listener I started, `turbo run dev` again, up in 1s
        curl of the SSR HTML:              the new classes, first try
```

So it is neither an SSR-only staleness nor an HMR-delivery problem: the dev server's module graph
never invalidated `src/routes/portfolio.tsx` at all. The practical consequence for this method is
severe and worth writing down for the next run: **a design check made after an edit and before a
restart measures the page as it was before the edit**, and nothing in the check's answer can tell you
so — the pairing is read back against a tree and a paint that really are the ones it was settled
against, because the page really has not changed.

What I did not establish: whether a non-route module invalidates normally (only `portfolio.tsx` was
edited), and the cause. Five conciv dev servers were listening on this machine throughout, which is a
plausible place to look. The workaround used for the rest of the run was to batch page edits and
restart the dev server once after each batch, re-running the page-holding Playwright script
afterwards; the persistent profile kept the widget's trust across all three restarts, so no login was
needed after the first.

## The two controls, on this commit

Both were run against **ed6a1e81f8**, with the Team design
`https://www.figma.com/design/OeGlUQ32uOTCQS1uxqMzTL/Shadcn-Space?node-id=2683-1097`, by navigating
the same 1440px tab with `external_tanstack_navigate`, calling
`external_design_get({design, page: null, region: null, document: null, limit: 200})` and counting
with `external_design_query({from: 'edges', route, design, where: 'kind == "fom-dom"', limit: 200})`.
Both read **the Figma REST API**, because `document` is null for them by design.

**Negative control — Team design against `/about-us`: 0 of 54 accounted, 0 seated. No regression.**

```
route         /about-us
designSource  the Figma REST API   (readerFormat 1, readerStatus "older", read "stored", age 76802526)
edges         total 66   states {orphan: 66}   unevaluable []
accounted     54         states {unmatched: 54}
unpaired      66
regions       [{region: {model: "fom", key: "2683:1097"}, verdict: "unsettled"}]
intervals     width 1440 -> 1 hint; 18 further widths -> 0 hints each
unsent        []
```

Every one of the 66 `fom-dom` edges is `orphan` and `unevaluable` is empty, so the count establishes
itself. **Nothing above zero. The maintainer's verified zero holds.**

**Positive control — the same design against `/team`: 54 of 54 on-page, 70 of 70 edges matched.**

```
route         /team
designSource  the Figma REST API   (readerFormat 1, readerStatus "older", read "stored", age 76809745)
edges         total 70   states {matched: 70}   unevaluable []
accounted     54         states {on-page: 54}
unpaired      0
regions       [{region: {model: "fom", key: "2683:1097"}, verdict: "done"}]
intervals     width 1440 -> 44 hints; 12 further widths -> 0 hints each
unsent        []
```

`verdict: "done"` on the first call, no repair and no second `get`. Both denominators reproduce the
Footer, Hero, Login, Navbar, Features and Services runs exactly — 66 edge rows on `/about-us` and 70
on `/team` for one 54-node design, and 44 hints at 1440 on `/team`.

## What I would fix first

1. **I1.** Two counts of a check — `pixels.pairs` and `unexplained` — can read zero for a revision
   whose pixel pass has not landed, with `pending`, `unserved` and `transportCut` all empty and
   `unsent` naming neither of them. A caller who reads `unexplained: 0` is entitled to believe no
   region differs beyond chance; here four did, the largest in 85 114 of 208 680 pixels. `pending`
   already exists on both answers and is the field for it. The verdict and the score are unaffected,
   so this is a one-answer change that gates nothing.
2. **P9, for whoever owns the dev loop.** A dev server that silently serves a pre-edit module makes
   every design check after an edit a measurement of the wrong page, and no field of any answer can
   report it, because from the instrument's side nothing has changed. It cost this run three server
   restarts and nearly cost it a false set of numbers. Worth reproducing on one worktree with one
   server before anything is concluded about the cause.
3. **P2 and P6, for the maintainer rather than for the instrument.** Two of the four photographs are
   named for the other card's photograph in one of the two frames, and the first card's metadata gap
   is 12 where the other three are 16. Both are cheap to fix in the design and cheap for the page to
   follow; neither costs anything today.
4. **Nothing else.** The other six page findings are the border model, the webfont, two token gaps,
   the image crops the design states beyond cover, and the band between the two widths the design
   draws — all measured, all open for stated reasons, and none of them a fault in the page. **The
   instrument found no page fault on this section**, which on a page that seats 86 of 86 design nodes
   across two frames with zero departures is the result it should give.

## The calls, in order

1. `git branch --show-current` and `git log -1` answered
   `feat/the-portfolio-section-is-built-from-its-design` at **153ee94b0c**, clean; `pnpm install` in
   the fresh worktree.
2. `TURBO_CONCURRENCY=70% pnpm exec turbo run dev --filter=design-playground-example -- --port 3051`,
   handed to the harness as a background task. Listener pid 92188, kept.
3. **Seven Figma MCP calls**: `create_session`, `get_metadata` on the page `90:2106` to find the
   frames, then `get_metadata`, `get_design_context` and `get_variable_defs` for each of the two
   frames. The Figma plugin's `figma-design-to-code` skill was loaded before the first
   `get_design_context`, as that tool requires. Two screenshots came back with the design contexts
   and were used as the visual target.
4. The six answers written verbatim to `/tmp/portfolio-run/doc/` and their lengths and djb2 hashes
   taken; every later program rebuilt them as `String.raw` literals with `@@T@@` / `@@S@@`
   placeholders and refused to call anything unless all twelve numbers matched.
5. The four images fetched with `curl -sL` to `/tmp/portfolio-run/img`, their pixel sizes and sha256s
   taken, and copied to `apps/examples/design-playground/public/portfolio/` under names from the
   design's own card titles.
6. `/portfolio` written (92 lines); `node node_modules/@conciv/cli/dist/bin.js auth link
   http://localhost:3051/portfolio --json` from the host directory; a Playwright persistent profile
   at `/tmp/portfolio-run/profile` holding two pages at 1440x1000 and 375x900. Authorised first time.
   **The two tabs came back from `list_tabs` in the reverse of the order they were opened, again**,
   so `innerWidth` was read in each before either was trusted, after every restart.
7. A sandbox probe: `typeof fetch` is `undefined`, `Object.getOwnPropertyNames(globalThis)` is 224
   names with no decoder, so the document must ride in the program text.
8. `external_design_get` with both URLs and the six answers as `document` against the first build →
   `served.designSource` the MCP on both frames, `accounted` 78 with 54 `unmatched`, plus
   `from: 'stated'` for both frames (43 each, `unevaluable: []`) and
   `external_design_components({limit: 30})` before any component was written.
9. Playwright geometry at 1440 and 375, which found the image frames at 805.7 / 435.4 / 370 / 423
   rather than 370 — an `aspect-ratio` box grown past its ratio by the in-flow `<img>` inside it.
   Fixed with `relative` on the frame and `absolute inset-0` on the image. **The fix did not reach
   the page**; three probes established P9, and the dev server was restarted (pid 37428 killed by the
   pid I started, then a new listener).
10. Screenshots at both widths against the design's own, which found the mobile headline balanced
    where the design wraps greedily. Fixed by making `text-balance` `xl:` only. Second restart;
    Playwright geometry re-taken and unchanged elsewhere.
11. `external_design_get({repair: true})` with both frames and both `external_design_check`s, the
    mobile one by `page: {tab, route}` into the 375 tab → **`done` and `done`, 0 departures, 43 of 43
    seated on each frame**, revisions 911 and 912.
12. `from: 'edges'`, `from: 'findings'`, `from: 'unexplained'` and `from: 'assets'` at those two
    revisions, with `unevaluable` checked empty on every one; twelve seats per frame read back and
    matched against the element each names.
13. Two consecutive checks of each region, the second pinned — byte-identical on both. **This is the
    program that found I1**, because its `pixels.pairs` and `unexplained` disagree with the first
    program's for the same revisions.
14. One refutation attempt for I1, run rather than assumed: a desktop-only `repair` (revision 940) and
    three checks in a row, whose first already carried the pixel evidence. **Did not reproduce; said
    so.**
15. The two controls: `external_tanstack_navigate` to `/about-us`, `external_design_get` and
    `from: 'edges'` on `2683:1097`, then the same for `/team`, then back to `/portfolio`.
16. Playwright passes at 375, 1024, 1279, 1280 and 1440 for the breakpoint, overflow, iframe and
    outline checks, and full-page screenshots at 1440 and 375 compared against the design's own.
17. `fallow audit --format json --quiet --explain --gate-marker agent` → `verdict: "pass"`,
    `changed_files_count: 6`, 0 dead-code issues, 0 complexity findings, 0 clone groups. Commit
    **ed6a1e81f8**.
