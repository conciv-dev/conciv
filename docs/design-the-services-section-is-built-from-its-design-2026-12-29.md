# The services section is built from its design

Twelfth acceptance run of the design-pairing instrument, and the first since ten PRs landed on `main`
— the cover fix, the stale-cover fix, `accounted` per frame, the mirror settling, the multi-design
band fix among them. Nobody had re-measured the four goal numbers since the eleventh run, so this run
measures them on a section never built before. The page is `/services` in
`apps/examples/design-playground`, built from Figma `OeGlUQ32uOTCQS1uxqMzTL`, page **Services
Section** (`90:2109`), component set **"Services 01"** (`2683:2124`), frames `2683:2123`
(Device=Desktop, Mode=Light, 1440x796) and `2683:2122` (Device=Mobile, Mode=Light, 375x1696), both
passed to `external_design_get` in one array.

**The four numbers, up front.**

1. **The negative control stays at 0 of 54 paired.** 66 `fom-dom` edges on `/about-us`, every one
   `orphan`, `unevaluable: []`, `accounted` 54 of 54 `unmatched`.
2. **The positive control stays at 54 of 54.** 70 edges on `/team`, every one `matched`,
   `verdict: "done"` on the first call, 44 hints at 1440.
3. **`external_design_check` reported a GOSPA score on every run.** Six checks in this run, six
   `quality.score` values: 0.9788956676893754 three times on the desktop region and
   0.9568900024557636 (and 0.9568894670941538 at the earlier revision) on the mobile one.
4. **"Instrument or page?" reads 1 / 10 this run** — one instrument defect, ten findings about the
   page, the design or the project. Four of the eleventh run's seven instrument defects did not
   reproduce.

One `get_metadata` on the page id found the frames. The page holds two component sets and two
annotation frames. **Taken:** `2683:2123` and `2683:2122` of "Services 01". **Skipped:** `2857:18290`
(Device=Mobile, Mode=Dark) and `2857:18337` (Device=Desktop, Mode=Dark) of the same set, out of scope
because the playground renders the light theme; the whole of **"Services 02"** (`2683:2562`), which
has **no Desktop/Light frame at all** — it lists `2683:2561` and `2785:3251` both as
`Device=Desktop, Mode=Dark`, plus `2683:2560` Mobile/Dark and `2785:3215` Mobile/Light, so no
light-theme desktop frame exists to build against (P10); and the two 3830x74 annotation frames named
`.` (`2711:970` "Creative Services Overview" and `2711:986` "Dark Services Animated Block"), which
are captions and not designs.

Measured against **14ffc3137bc4e2b8c4b0f8dbbd4b96e7e60f0cf1**
(`feat(design-playground): the services section is built from its design`), which is this branch's
tip on `origin/main` at **2f61a04195**. Every number below was read off a live call against
`http://localhost:3045/services`, in two headless authorised pages at 1440x1000 and 375x900, except
where it says Playwright, which means a separate headless browser with no widget in it.

**Which door answered.** `served` read
`{readerFormat: 2, readerStatus: "current", designSource: "the Figma MCP the agent holds", age: 0, read: "fresh"}`
on **every one of the eleven design calls of this run whose `served` I read back** — three in the
first program (`external_design_get` on the empty page and `external_design_query` `from: 'stated'`
for each frame), four in the second (two gets, two checks) and four in the third. Five further calls
carried the same document and I did not read their `served`: the two pinned checks, and the three
calls of the last program. Nothing answered `the Figma REST API` except the two controls, which pass
`document: null` by design and therefore read the REST door; their `served` reads
`{readerFormat: 1, readerStatus: "older", designSource: "the Figma REST API", age: 68112374 / 68119576, read: "stored"}`.
Their counts and this run's are not comparable and are not compared.

**How the document was handed back.** Six MCP answers — `get_metadata`, `get_design_context` and
`get_variable_defs` for each of the two frames — written into every `execute_typescript` program as
string literals and passed whole as `document`. Their lengths on disk were
`[3278, 13642, 2119, 3083, 13542, 1901]` bytes; inside the sandbox they measure
`[3278, 13640, 2119, 3083, 13540, 1901]` UTF-16 units (each `get_design_context` holds one `’`,
3 bytes and 1 unit) and djb2-hash to
`[453832150, 194524878, 1330809469, 696499245, 2228972715, 308223808]`. **Every program recomputed
both the lengths and the hashes and refused to make a single design call unless all twelve numbers
matched the ones taken off disk.** All four programs passed on the first attempt. Four mechanical
notes for the next run, each of which cost a call here:

- **`String.raw` alone is not enough for this design.** The eleventh run's note — that `String.raw`
  is what keeps the `\/` sequences inside class names — still holds (39 of them in the desktop
  context). But a template literal also _ends_ at the first backtick and _interpolates_ at the first
  `${`, and this `get_design_context` carries **32 backticks and 7 `${`** on the desktop frame and
  **24 and 7** on the mobile one, spread through the JSX (`{\`Brand \`}`) and not only through the
  asset constants. Writing each backtick as `@@T@@`and each`${`as`@@S@@`inside the raw literal
  and restoring them with`.split().join()` keeps both properties and is what the hash guard
  confirmed.
- **Base64 is not a way round it.** The sandbox has no `atob`, no `Buffer` and no `TextDecoder`:
  `Object.getOwnPropertyNames(globalThis)` answers 56 names and not one of them is an encoder.
- **The document cannot be cached between calls.** `globalThis.__doc` set in one `execute_typescript`
  program reads `undefined` in the next, so every document-carrying call pays for the literals again.
  Four programs carried the document in this run.
- **`external_page_eval` refuses array spread in its `code`.** A `code` string containing
  `[...el.children]` comes back `SyntaxError: unexpected character` before it reaches the page; the
  identical function body runs fine under Playwright. Two probes died on it. `external_page_eval` is
  not on this path anyway, and every geometry number below was taken with Playwright instead.

## Instrument or page?

**11 findings. 1 is the instrument talking about itself; 10 are about the design, the page or the
project.**

|                                                | FAQ (#1812) | Testimonials | Bento   | Footer | Hero    | Login   | Navbar | Features | this run    |
| ---------------------------------------------- | ----------- | ------------ | ------- | ------ | ------- | ------- | ------ | -------- | ----------- |
| findings, instrument / page                    | 13 / 8      | 11 / 10      | 8 / 10  | 8 / 11 | 7 / 13  | 8 / 12  | 9 / 8  | 7 / 9    | **1 / 10**  |
| page faults the instrument found and I closed  | 0           | 3            | 4       | 2      | 4       | 3       | 1      | 1        | **2**       |
| departures at the end, desktop + mobile        | 1           | 1            | 73      | 0      | 2 + 0   | 0 + 1   | 1 + 0  | 4 + 0    | **3 + 4**   |
| hints at an evidential width, at the end       | 0           | 40 + 40      | 40 + 40 | 0 + 0  | 67 + 56 | 8 + 14  | 12 + 0 | 31 + 0   | **23 + 23** |
| `unserved` / `unanswered` on the final `get`   | 24 / 2      | 8 / 2        | 0 / 0   | 0 / 0  | 0 / 0   | 0 / 0   | 0 / 0  | 2 / 0    | **0 / 0**   |
| widths or heights written to close a departure | 0           | 0            | 0       | 0      | 0       | 0       | 0      | 0        | **0**       |
| design nodes seated, desktop / mobile          | —           | —            | —       | —      | 120/110 | 14 / 22 | 17 / 3 | 31 / 30  | **30 / 29** |

Each frame of this design has **30** nodes by `from: 'stated'`, `unevaluable: []`. Desktop seats
**30 of 30**, `missed: 0`, `invented: 0`. Mobile seats **29 of 30**; the one it misses is the `image`
icon instance (`2683:2054`), refused `priced-out`.

**The largest finding of this run is what did _not_ happen.** Four of the eleventh run's seven
instrument defects are gone on this commit, each ruled out by a measurement rather than by silence:

| eleventh run                                                          | this run                                                                                                                                      |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| **I3** `accounted` never carries the mobile frame's rows              | **gone.** `accounted` is **60** rows on the two-frame `get` — 30 per frame, matching `from: 'stated'` exactly on both                         |
| **I6** component instances are counted in `nodes` but not `accounted` | **gone.** All seven instances of each frame (1 Badge, 5 icons, 2 buttons) are `accounted` rows; 30 = 30 on both frames                        |
| **I4** the mobile region writes zero `intervals[].hints` at 375       | **gone.** 23 hints at 375 (`{flow: 18, escape: 5}`), from the 1440 tab and from the 375 tab alike                                             |
| **I5** two consecutive checks answer different `measured` lists       | **gone.** The unpinned and the pinned check answer byte-identical `measured`, `score`, `seated`, `revision` and `departures`, on both regions |

**The one that remains is the eleventh run's I1, and this run measures the threshold behind it.**

## Verdict, GOSPA and intervals at both widths

Final `external_design_check`, one region each, each paired from the tab at that region's own width,
with the full six-answer `document` on every call:

```
2683:2123  Device=Desktop, Mode=Light                   verdict "broken"
  served   {readerFormat: 2, readerStatus: "current",
            designSource: "the Figma MCP the agent holds", age: 0, read: "fresh"}
  pairing  {read: "stored", revision: "594", age: 4670}
  quality  {score: 0.9788956676893754, distance: 0.6331299693187367, nodes: 30,
            seated: 30, kept: 30, localisation: 0.6331299693187367,
            missed: 0, invented: 0, fit: 0.9788956676893753, decided: 0.7526351713917376}
  departures 3
    [escape 2670:831  background-color, suspect "undecided", saw "undistinguished"]
    [escape 2670:12774 width,           suspect null (undecided), saw "differences"]
    [escape 2670:834  color,            suspect "undecided", saw "nothing"]
  tentative []   lost 0   unpaired []
  unexpressible 2  [gap 2670:844 "the design states no gap", escape 2670:12774]
  addressed 1      [2670:12774]
  unexplained 23   largest [2670:844, box {x:144,y:574,w:1152,h:130}, 102239 px, 3878 differing]
  measured [375, 1440, 703, 895, 1151]
  unserved []   transportCut []   unsent [{field: "pixels.pairs", total: 43, held: 40, left: 3}]
  pixels.pairs 40

2683:2122  Device=Mobile, Mode=Light                    verdict "broken"
  served   {readerFormat: 2, readerStatus: "current",
            designSource: "the Figma MCP the agent holds", age: 0, read: "fresh"}
  pairing  {read: "stored", revision: "596", age: 1671}
  quality  {score: 0.9568900024557636, distance: 1.2932999263270926, nodes: 30,
            seated: 29, kept: 29, localisation: 0.7932999263270925,
            missed: 1, invented: 0, fit: 0.9726448301266519, decided: 0.7682381613442798}
  departures 4
    [escape 2683:2047 background-color, suspect "undecided", saw "undistinguished"]
    [escape 2683:2048 width,            suspect null (undecided), saw "differences"]
    [escape 2683:2049 color,            suspect "undecided", saw "nothing"]
    [escape 2683:2057 width,            suspect null (undecided), saw "differences"]
  tentative [2683:2061 x2, both coverLevel 1]   lost 0
  unpaired  [2683:2054]
  unexpressible 3  [gap 2683:2053 "fewer than two children are paired with the page",
                    escape 2683:2048, escape 2683:2057]
  unexplained 17   largest [2683:2043, box {x:16,y:182,w:343,h:1136}, 32928 px, 2600 differing]
  measured [375, 1440, 703, 895, 1151]
  unserved []   transportCut []   unsent []
  pixels.pairs 37
```

`intervals` on the final `external_design_get`s (`limit: 200`, `repair: true`):

```
from the 1440 tab, both frames passed
  width 1440  hints 23  {flow: 18, escape: 5}   unevaluable 0
  width  375  hints 23  {flow: 18, escape: 5}   unevaluable 0
  widths 703, 895, 1151                          unevaluable 1 each, hints 0

from the 375 tab, the mobile frame passed alone
  width  375  hints 23  {flow: 18, escape: 5}   unevaluable 0
  widths 703, 895, 1151                          unevaluable 1 each, hints 0
```

The `unevaluable` entries each read, verbatim (the 703px one):

```
Device=Mobile, Mode=Light states no reflow rule anywhere, so the design is evidence at the 375px it
was drawn at and states nothing at 703px: an auto-layout squeezed to another width is this reader's
arrangement and not the designer's…
```

That is correct and is not a finding: two frames are evidence at two widths, not across the band
between them. **`unserved` is empty on every call of this run, and so is `unanswered`** — the first
of the twelve runs where both are empty on both frames.

**Reproducibility.** Two consecutive checks of each region, the second pinned, with nothing between
them, answer byte-identical `score`, `seated`, `revision`, `departures`, `pixels.pairs` **and
`measured`** — on the desktop region and on the mobile one. The eleventh run's I5 does not reproduce.

## What was built

`/services` renders one `<main>` holding one `<section>`: a centred `Badge`, a two-line headline,
five tinted service cards and a dark CTA band pairing a two-line call with two round link buttons.
One file, `apps/examples/design-playground/src/routes/services.tsx`, 92 lines. **No asset was
downloaded and nothing was added to `public/`.**

The five card icons are `SwatchBook`, `WandSparkles`, `ChartPie`, `Image` and `AppWindowMac` from
`lucide-react`, which `features.tsx`, `team.tsx` and `faq.tsx` already establish as the project's icon
source; the button arrow is `ArrowUpRight`, as `navbar.tsx:40` and `hero.tsx:475` already write it.
Each was checked path for path against the design's own export, fetched to `/tmp` and deleted:

| design export               | lucide geometry at 24                                | scale | verdict |
| --------------------------- | ---------------------------------------------------- | ----- | ------- |
| `swatch-book` 32 viewBox    | `M11 17a4 4 0 0 1-8 0V5…` + 3 more                   | 4/3   | exact   |
| `wand-sparkles` 32 viewBox  | `m21.64 3.64-1.28-1.28…` + 7 sparkle strokes         | 4/3   | exact   |
| `chart-pie` 32 viewBox      | `M21 12c.552…` and `M21.21 15.89A10 10 0 1 1 8 2.83` | 4/3   | exact   |
| `image` 32 viewBox          | rect 18x18 @3,3 r2, circle r2 @9,9, `m21 15-3.086…`  | 4/3   | exact   |
| `app-window-mac` 32 viewBox | rect 20x16 @2,4 r2 + three `h.01` dots               | 4/3   | exact   |
| `arrow-up-right` 16 viewBox | `M7 7h10v10` and `M7 17 17 7`                        | 2/3   | exact   |

`9.33333 × 3/4 = 7` against Lucide's `M11 17a4 4 0 0 1-8 0`, `28.8534 × 3/4 = 21.64` against
`m21.64 3.64`, `28.2801 × 3/4 = 21.21` against `M21.21 15.89`, `11.3333 × 3/2 = 17` against
`M7 7h10v10` — the design's icons are Lucide's at its own coordinates, arcs flattened to cubics by
the exporter.

Only the stroke weights had to be reasoned. The five 32px exports draw `stroke-width="2"` in a 32
viewBox, which is 2 CSS px, and Lucide renders `strokeWidth × size / 24`, so at `size-8` the default
`strokeWidth` of 1.5 gives `1.5 × 32/24 = 2` exactly — **no `strokeWidth` prop is written for any card
icon**, and `getComputedStyle` reads `stroke-width: 2px` on all five. The 16px arrow export draws
`stroke-width="1.5"` in a 16 viewBox, which is 1.5 CSS px, so at `size-4` it needs
`strokeWidth={2.25}` (`2.25 × 16/24 = 1.5`); `navbar.tsx:40` already writes exactly that number for
exactly that icon. Measured on the page: card icons `32px × 32px` at `stroke-width: 2px`, arrows
`16px` at `stroke-width: 2.25` (1.5 CSS px rendered).

Reused rather than rebuilt: `Badge` with `variant="outline"` at `px-3 py-1 text-sm font-normal
gap-1.5`, which is the design's 12 / 4 / 14 / 20 / 6 exactly, following `features.tsx:52` and
`faq.tsx:64`. `external_design_components({limit: 30})` was called before any component was written;
it answered 30 `kit`-tier rows and no `app`-tier row, which is `SKILL.md`'s own warning that "the
`kit` tier lists before the `app` tier, so a small `limit` hides the project's own components" — the
project's `Badge` and `Button` were found by reading `features.tsx` instead.

The round CTA buttons are a local `RoundLink` in the page file: the catalog holds no such component,
and `navbar.tsx:36-41` and `hero.tsx:472-477` each write the same shape inline, so a third inline
copy in the page file is what the project does rather than a new shared part.

**No width and no height is written in any class, bracket or `calc`.** A scan of the file for `w-[`,
`h-[`, `size-[`, `max-w-[`, `min-w-[`, `basis-[` and `calc(` returns nothing. The numbers in the file
are:

- `size-8` on the five card icons and `size-4` on the two arrows. **These are the two places the file
  states a box.** The design states 32x32 and 16x16 for those nodes; Lucide's own default is 24 and
  renders 24 without them. They follow `features.tsx:36`, `team.tsx:73` and `navbar.tsx:40`, and they
  are recorded here rather than hidden.
- `strokeWidth={2.25}` on the arrows — a stroke weight, not a box.
- `rounded-[12px]` — the design's `radius/radius-12`, for which the project has no token
  (`--radius-lg` is 10px and `--radius-xl` is 14px); `faq.tsx:48` and `features.tsx:17` already write
  it this way (P7).
- `tracking-[-1px]` on the headline, the card titles and the CTA call — the design's
  `font/letter spacing/regular`, as `team.tsx:106`, `faq.tsx:70` and `features.tsx:57` write it.
- `min-w-px` on the one `flex-1` node, which is the design context's own class on every such node.

Every place the design fixes a layout dimension is a relationship instead:

- the banner is `px-4 py-8 xl:px-20 xl:py-24`, which is the design's 16/32 at mobile and 80/96 at
  desktop, and `gap-8 xl:gap-16` is its 32 and 64;
- the header and the card group take `xl:px-16`, which is the design's 0 at mobile and 64 at desktop;
- the five columns are `w-full` inside a `flex-col` at mobile and `xl:min-w-px xl:flex-1` inside a
  row of `xl:gap-6` at desktop, so at 1440 each comes to (1152 − 4×24) ÷ 5 = **211.2**, which is the
  width the design draws on every card. Nothing is written down, and the page measures 211.2 on all
  five;
- the card gap is `gap-12 xl:gap-16` — the design's 48 at mobile and 64 at desktop;
- the CTA band is `flex-col gap-12 items-center` at mobile and `xl:flex-row xl:justify-between
  xl:gap-0` at desktop, which is the design's two arrangements;
- the headline and the CTA call flow as two lines from one `<br />` at both widths, which is the
  design's two drawn lines without its 386px and its 434px;
- the card title is `xl:w-full`, because the design hugs it at mobile (`whitespace-nowrap`, 88 wide)
  and fills it at desktop (`min-w-full`, 147.2 wide).

Measured against the frames, at the end, by Playwright at 1440x1000 and 375x900:

|               | design @1440          | page @1440                  | design @375        | page @375                    |
| ------------- | --------------------- | --------------------------- | ------------------ | ---------------------------- |
| root          | 1440x796 @0,0         | 1440x**800** @0,0           | 375x1696 @0,0      | 375x**1702** @0,0            |
| header group  | 1280x140 @80,96       | 1280x**142** @80,96         | 343x116 @16,32     | 343x**118** @16,32           |
| badge         | 77x28 @681.5,96       | **78.9x30** @680.5,96       | 77x28 @149,32      | **78.9x30** @148,32          |
| headline      | 386x96 @527,140       | **374.4x96** @532.8,**142** | 343x72 @16,76      | 343x72 @16,**78**            |
| cards wrapper | 1280x400 @80,300      | 1280x**402** @80,**302**    | 343x1484 @16,180   | 343x**1488** @16,**182**     |
| cards row     | 1152x224 @144,300     | 1152x224 @144,**302**       | 343x1136 @16,180   | 343x1136 @16,**182**         |
| card 1        | 211.2x224 @144,300    | 211.2x224 @144,**302**      | 343x208 @16,180    | 343x208 @16,**182**          |
| card 5        | 211.2x224 @1084.8,300 | 211.2x224 @1084.8,**302**   | 343x208 @16,1108   | 343x208 @16,**1110**         |
| card 1 icon   | 32x32 @176,332        | 32x32 @176,**334**          | 32x32 @48,212      | 32x32 @48,**214**            |
| card 1 title  | 147.2x64 @176,428     | 147.2x64 @176,**430**       | 88x64 @48,292      | **86.3x64** @48,**294**      |
| CTA band      | 1152x128 @144,572     | 1152x**130** @144,**574**   | 343x316 @16,1348   | 343x**320** @16,**1350**     |
| CTA call      | 434x64 @176,604       | **364.8x64** @**177**,607   | 279x96 @48,1380    | **277x96** @**49**,**1383**  |
| buttons group | 371x48 @893,612       | **372.5x50** @890.5,**614** | 279x108 @48,1524   | **277x110** @**49**,**1527** |
| button 1      | 189x48 @893,612       | **188.8x48** @890.5,**615** | 189x48 @93,1524    | **188.8x48** @93.1,**1527**  |
| button 2      | 170x48 @1094,612      | **171.8x50** @1091.2,614    | 170x48 @102.5,1584 | **171.8x50** @101.6,**1587** |

Every box the design states is matched to within the 1px-a-side the CSS border box adds (P3), the
sub-pixel the webfont costs (P6), and the two places the design fixes a length the page reaches
another way (P4, P5). `scrollWidth` equals `clientWidth` at 375, 1024, 1279, 1280 and 1440, so
nothing overflows at any width either side of the breakpoint, and the layout flips at exactly 1280,
checked at 1279 (cards column, banner `32px 16px`) and 1280 (cards row, banner `96px 80px`).

The design's five accent colours are `blue-500`, `orange-400`, `teal-400`, `sky-400` and `red-500` at
full strength and at 10% — exactly Tailwind's palette names, which the project already writes:
`about-us.tsx:7-9` writes `bg-blue-500/10 text-blue-500`, `bg-teal-400/10 text-teal-400` and
`bg-orange-400/10 text-orange-400` for the same design family, and `pricing-01.tsx:14` and
`contact.tsx:37` the same. **No colour token was added, renamed or invented, and no hex,
`color-mix()` or local custom property was written.** What the design's white and near-black bind to:
`Other colors/white/white-100` `#ffffff` is `--background` (`oklch(1 0 0)`, exact);
`Other colors/grey/primary` and `foreground` `#030712` are `--primary` and `--foreground`
(`oklch(0.1296 0.0274 261.69)`, exact); `Other colors/white/white-50` `#ffffff80` is
`background/50`; `border` and `Outline/Border` `#e5e7eb` are `--border` (P8); `shadow/xs`
(`DROP_SHADOW #0000000D, offset (0,1), radius 2, spread 0`) is Tailwind's `shadow-xs`
(`rgba(0,0,0,0.05) 0 1px 2px 0`), exact.

## Instrument — 1

### I1. A 32x32 design icon loses its seat to one of the `<svg>`'s own `<path>` children, because `extent` is **0** on the `<svg>` and **1.0143** on every child, and the departure that follows describes the page in two terms that are measurably false of it. Standing — the Features run's I1, now with the handicap and the threshold measured.

Five icons per frame, and the outcome splits by a margin this run can name. The ballots for the
desktop frame at revision 591, sorted by score:

```
2670:886  (swatch-book, 4 paths)
  [<svg>  …/FPYvCw/2gADMA/tQuUAw    3.8210  chosen  {geometry 2.9242, extent 0,      family 0.3968}]
  [path 3 …/2gADMA/tQuUAw/3         3.0635          {geometry 1.6524, extent 1.0143, family 0.3968}]
  → the <svg> leads on geometry by 1.2718, which beats the 1.0143 the extent term hands the child

2670:12774 (wand-sparkles, 8 paths)
  [path 0 …/2gADMA#1/tQuUAw/0       3.8417  chosen  {geometry 2.4307, extent 1.0143, family 0.3968}]
  [<svg>  …/FPYvCw/2gADMA#1/tQuUAw  3.3022          {geometry 2.9055, extent 0,      family 0.3968}]
  → the <svg> leads on geometry by only 0.4748, and loses the seat by 0.5395
```

`extent` is **1.0143** on every `<path>`, `<rect>` and `<circle>` child of every icon in the desktop
frame and **0.9358** in the mobile one, and **0** on every `<svg>`. So the `<svg>` carries a fixed
handicap of about one point, and it keeps its seat exactly when its geometry term leads its best
child's by more than that. On this page that decides **1 of 5 icons on the desktop frame** and
**3 of 5 on the mobile one**:

```
desktop, revision 594   2670:886   swatch-book     → <svg>, coverLevel 0, confidence 0.9781
                        2670:12802 chart-pie       → <svg>, coverLevel 0, confidence 0.9772
                        2670:12770 image           → <svg>, coverLevel 0, confidence 0.9772
                        2670:13323 app-window-mac  → <svg>, coverLevel 0, confidence 0.9777
                        2670:12774 wand-sparkles   → <path 0>,            confidence 0.9785
mobile,  revision 596   2683:2045  swatch-book     → <svg>, coverLevel 0, confidence 0.9596
                        2683:2051  chart-pie       → <svg>, coverLevel 0, confidence 0.9755
                        2683:2048  wand-sparkles   → <path 0>,            confidence 0.9748
                        2683:2057  app-window-mac  → <path 0>,            confidence 0.9683
                        2683:2054  image           → orphan, refusedWhy "priced-out"
```

`2683:2054` is the same icon that seated cleanly on its `<svg>` in the desktop frame. Its mobile
ballots: the `<svg>` at 3.2100 (geometry 2.8132, extent 0), the best child at 3.4657 (geometry
2.1332, extent 0.9358). The child outscores the parent by 0.2557, is then refused `priced-out`, and
the design node ends with no seat at all — which is the `missed: 1` in the mobile `quality` and the
one `unmatched` row in `accounted`.

The departure that follows, `from: 'findings'` at revision 594:

```
kind "escape"  design 2670:12774  property "width"  verdict "violated"  stands "confident"
saw "differences"   placed "unresolved"
states.why "The check found a difference in width. The reader found no authored name on either side
  (the project names size with --spacing, the nearest of them further from the 32px the design states
  than one step of the scale it belongs to, so no token of the project names it)."
observed   "the page lays this node out at a length the design does not state, and one of the two
  sides holds nothing with an area along that axis… and the page holds that length with min-width and
  max-width, whose va…"
```

**Both of those sentences are false of the element the design node names.** Measured by Playwright at
1440, on all five icons:

```
class "lucide lucide-wand-sparkles lucide-wand-2 size-8 shrink-0"
  <svg>  box 411.19,334  32 x 32
  computed  width 32px   height 32px   min-width auto   max-width none   stroke-width 2px
  child 0   box 413.86,336.67  26.67 x 26.67
```

The page lays that node out at **exactly** the 32px the design states; `size-8` is 8 × `--spacing`
= 32px on the nose, so the project's own scale names it; and the length is held by `width` and
`height`, with `min-width: auto` and `max-width: none`. The 26.67px the reader is describing is the
`<path>` it seated instead. The check itself says so in `addressed`, whose only entry for the desktop
region is `2670:12774` — the one finding whose page address is not the node the pairing picked.

**What would show this is not an instrument defect, and what each check answered:**

- _the page does not render a 32x32 element there._ It does, on all five icons, measured above, and
  the four that seat on their `<svg>` seat on exactly such an element.
- _the `<svg>` was never considered._ It was: it is in `from: 'ballots'` with **the highest geometry
  term of any candidate for that node** (2.9055 of 2.4307 for the winner), and it is not among the
  `culled`.
- _`extent` is 0 for every candidate, so it decides nothing._ It is not: 1.0143 on every leaf of the
  desktop frame and 0 on every `<svg>` of it, and the four icons that keep their seat keep it by
  out-leading that number on geometry.
- _the icon is not an accounting unit, so nothing is owed for it._ False here, unlike in the Features
  run: all five icons are `accounted` rows, counted in `quality.nodes`, and given `edges`.
- _it is a mobile-only effect._ It is not: it costs one seat on the desktop frame and three on the
  mobile one, on the same five icons.

**Not worked around.** The Features run ran the counterfactual — wrapping each icon in a `size-8`
span, which is the structure the design itself states — and measured that it changed nothing; this
run did not repeat it, and the shipped page carries no wrapper.

### Recorded, not filed

- **`quality.score` bit-identical across a page edit that closed two real departures.** Revision 591
  (five departures, two of them `flow` violations) and revision 594 (three departures, both `flow`s
  closed) both answer `score 0.9788956676893754, distance 0.6331299693187367, seated 30, missed 0`.
  The brief names this as known and by design — GOSPA reads the evidence a pairing carries for its
  seats, not what those seats draw — and `SKILL.md` says so in as many words. **Sixth record of it.**
  No fix attempted and not counted above.
- **The `declared` channel claimed 0 of 32.** Every entry of `declared` on the final desktop `get`
  reads `says: "unclaimed", failed: "not-equivalent"`, with the same `why`: "a settled pairing joins
  this design node to that element without saying the two are the same thing, and only an equivalence
  names one element an id belongs to". Every `fom-dom` edge of this run carries
  `relation: "contains"`, so no node of this page can be stamped. That is the documented behaviour
  and the entry names the step that would close it, so it is recorded rather than filed.
- **Both `unexpressible` gap entries are honest.** Desktop `gap 2670:844` reads "the design states no
  gap" — the design's CTA band has no gap class, which is true. Mobile `gap 2683:2053` reads "fewer
  than two children are paired with the page" — that card's two children are the orphaned `image`
  icon and its matched title, which is also true, and is a consequence of I1 rather than a second
  defect. Neither appears in `intervals[].hints` or in `from: 'findings'`, which is what "declined"
  means.
- **The mobile `tentative` rows are not a mis-seat.** `2683:2061` appears twice in `tentative`, which
  reads like the design's 279x108 button group being paired to two 41x40 circles. It is not:
  `from: 'edges'` shows `2683:2061` **matched** to `…/4Zo6tA/8id9xw` at `coverLevel 0` with
  confidence 0.9638, which `from: 'observations'` measures at `49,1527 277x110` — the right element.
  The two `tentative` rows are `coverLevel 1` cover members, `matched` on the desktop frame and
  provisional on the mobile one. **Checked before filing, and not filed.**
- **Pixel-evidence demotion was not refiled.** One departure of this run carries `saw: "nothing"`
  (the orange `color`) and one `saw: "undistinguished"` (the orange `background-color`); both are
  treated as carrying a real fault, as the proved negative on 11 110 findings requires.
- **No injected off-screen iframe appeared.** `document.querySelectorAll('iframe').length` is 0 at
  375, 1024, 1279, 1280 and 1440 in a headless browser that never loaded the widget.
- **The red boxes in a widget screenshot are the plugin's overlay, not the page.**
  `getComputedStyle(svg).outline` reads `oklab(0.708 0 0 / 0.5) none 3px` — `none` — at every one of
  those five widths.
- **The three `unread` entries are honest statements about the MCP, not defects.**
  `{facts: [opacity, reflow, constraints, ink], how: "uncarried"}`; `{facts: [tokens],
  how: "uncarried"}`; and `{facts: [sizing], how: "unspoken"}`, which names the three nodes it
  affects (`2682:18949`, `2785:2926`, `2670:846`). None carries an `instead`, which is correct: no
  further call closes them. **The Features run's I7 — an `unread` entry claiming a multi-line text
  node's words are written "nowhere a reader of its code can see" — did not appear**, although this
  design has five such nodes per frame.
- **`get_variable_defs` did not 403 on this file.** Both frames answered a full defs table.

## Page or design — 10

### P1. The design starts both of its desktop rows and centres both of its mobile ones; the page had written the mobile rule at both widths. Page fault, found by the instrument, closed.

The two departures the instrument found that were genuinely the page's, at revision 591:

```
{kind: "flow", design: 2670:822, target: "/…/jdaa1g/FPYvCw", suspect: "page",
 states: {axis: "row", wrap: "none", align: "center", justify: "start"}}
observed "axis=row, wrap=none, align=center, justify=center"

{kind: "flow", design: 2670:846, target: "/…/4Zo6tA/8id9xw", suspect: "page",
 states: {axis: "row", wrap: "none", align: "center", justify: "start"}}
observed "axis=row, wrap=none, align=center, justify=center"
```

The design's card row (`2670:822`) and button group (`2670:846`) carry `items-center` and no justify
at desktop, so both start; their mobile counterparts (`2683:2043`, `2683:2061`) carry
`justify-center`. The page had written `justify-center` at both widths — one cause, two departures.
Closed with `xl:justify-start` on each at revision 594: both are gone, the page reads
`justify-content: flex-start` at 1440 and `center` at 375, and **nothing moved on screen** — at 1440
the five cards already fill the row and the button group already hugs, so neither justify had a pixel
to spend. That is exactly the kind of statement a human eye cannot catch and the instrument can.

### P2. Tailwind v4's `orange-400` is **3.89 ΔE2000** from the `#fb923c` the design states, the project names nothing nearer, and the colour token set is closed. Open, and the one departure the page cannot close.

Four departures of this run — two per frame — are the orange card. `from: 'findings'` at revision
594, verbatim:

```
kind "escape"  design 2670:834  property "color"  verdict "violated"  stands "confident"
observed "oklch(0.75 0.183 55.934)"
why "the design binds color to a variable, so the two were compared at 3.5 delta E rather than 1 and
  they are apart by more than one notation of one token; the design states #fb923c for color and the
  page renders oklch(0.75 0.183 55.934), a colour the project names --color-orange-400 for… the
  project names no color token within 1 delta E of #fb923c, the nearest it names being
  --color-orange-400 at 3.9 delta E, so the step that states #fb923c here is a color token of #fb923c
  the theme does not name yet, and the design states #fb923c through a variable of its own, so which
  of them is wrong is not established here"
```

**Checked independently, and the instrument's number is right.** The design's five accents are
Tailwind **v3**'s hexes; the project runs `tailwindcss@4.3.3`, whose palette was re-authored in
oklch. Converting `theme.css`'s oklch values to sRGB and taking CIEDE2000 against the design's hexes:

| design states                     | tailwind 4.3.3 `theme.css`   | as sRGB   | ΔE2000   | departure? |
| --------------------------------- | ---------------------------- | --------- | -------- | ---------- |
| `blue-500-100` `#3b82f6`          | `oklch(62.3% 0.214 259.815)` | `#2b7fff` | **1.24** | no         |
| `Teal/teal-400-100` `#2dd4bf`     | `oklch(77.7% 0.152 181.912)` | `#00d5be` | **1.02** | no         |
| `sky/sky-400-100` `#38bdf8`       | `oklch(74.6% 0.16 232.661)`  | `#00bcff` | **1.48** | no         |
| `red/red-500-100` `#ef4444`       | `oklch(63.7% 0.237 25.331)`  | `#fb2c36` | **2.81** | no         |
| `Orange/orange-400-100` `#fb923c` | `oklch(75% 0.183 55.934)`    | `#ff8904` | **3.89** | **yes**    |

3.5 ΔE is the tolerance the reader uses for a variable-bound colour, and orange is the only one of the
five that crosses it — which is exactly which nodes raised departures and which did not. My 3.89
agrees with the instrument's "3.9" to the digit it printed.

**It is left open, and this is the brief's "if no token fits, stop and say so".** The instrument has
already searched the project's whole token space and reports `--color-orange-400` as the nearest it
names; nothing closer exists to point at. Closing it means a colour token of `#fb923c` the theme does
not name yet, which the closed token set forbids me to add. The alternatives were weighed and
refused: writing `bg-[#fb923c]/10` is a hex; `color-mix()` of my own is a local colour; swapping to a
differently-named Tailwind token to chase ΔE would fit the number and not the design, whose variable
is literally `Other colors/Orange/orange-400`. **Maintainer's call.**

### P3. Figma's inside stroke and the CSS border box differ by one pixel a side, and this run leaves it open. Standing from the Navbar run's P3 and P4 and the Features run's P2.

Every bordered element is 2px larger than the design states:

| element       | design | page | cause                           |
| ------------- | ------ | ---- | ------------------------------- |
| badge         | 28     | 30   | 1px border a side               |
| CTA band      | 128    | 130  | 1px border a side               |
| button 2      | 48     | 50   | 1px border a side               |
| header group  | 140    | 142  | the badge                       |
| buttons group | 48     | 50   | button 2                        |
| cards wrapper | 400    | 402  | the CTA band                    |
| root @1440    | 796    | 800  | the badge + the CTA band        |
| root @375     | 1696   | 1702 | the badge + the band + button 2 |

Those pixels are what the `unexplained` lists are made of. The largest desktop region is the CTA band
itself — 3878 of 102 239 weighed pixels differing, with `why` reading "Check the layout and its
children because the height is 128px in the design and 130px on the page" — and the two buttons
follow at 605 and 547. Nothing in the page is wrong at any of those places; the boxes are displaced
by the stroke model.

The Navbar run closed its version with `inset-ring-1 inset-ring-border`, a box-shadow that draws the
same 1px in the same token inside the same box, at the cost of its I3 — a `stroke` departure reading
`observed: "0px"` on every element that uses it. **This run does not adopt it and says why rather than
hiding it:** the design context's own word for these borders is
`border border-[var(--border,#e5e7eb)] border-solid`, the project's own `Badge` writes `border`, the
Features run made the same call for the same reason, and converting three elements would trade three
exact strokes for three departures of a defect another record already carries. _This paragraph is
reasoned from the Navbar run's measurement, not re-measured here._

### P4. The design fixes the desktop CTA call at 434px and the page hugs at 364.8. Open by construction; closing it means writing a width.

`2670:845` is `w-[434px]` in the design context. The widest of its two lines, "Start Your Creative
Journey with Us!" at 24px Google Sans, measures **364.8** on the page, so the design's box carries
69px of slack to the right of its own longest line. The page gets the same two lines from one
`<br />` in a box that hugs, inside a row that is `justify-between`, so the drawn result is the same
glyphs on the same two lines at the same left edge (design x 176, page x 177, the 1 being P3). The
only way to close it is `w-[434px]`, which the brief forbids and which would break the moment the
copy changed. **The instrument raised no `growth` departure for it** — this is my own measurement,
not a finding of the check.

### P5. The design's desktop headline node is 386 wide and the page's is 374.4, because the design's box includes a trailing space that HTML collapses. Open; the drawn glyphs are identical.

`2785:2926` is 386x96 at x 383 of a 1152 row; the page's `<h1>` measures 374.4x96 and sits at the
centred position that follows from it ((1440 − 374.4) / 2 = 532.8 against the design's
(1440 − 386) / 2 = 527). The difference is **11.6px**, which is one space of Google Sans at 48px:
`get_design_context` writes the first line as ``{`Where innovation `}`` — with the trailing space
inside the measured box — and the page writes `Where innovation <br />`, where HTML collapses it.
Both draw the same two lines of the same glyphs, centred. Closing it means `w-[386px]` or a
`&nbsp;`, the first forbidden and the second a lie about the text.

### P6. The webfont's metrics against Figma's cost under a pixel per run of text. Open and not closable.

Button 1 is 188.8 against a stated 189; button 2 is 171.8, which is 169.8 of content inside P3's 2px,
against a stated 170; the mobile card title is 86.3 against 88; the badge is 78.9, which is 76.9 of
content, against 77. The design's `get_design_context` names the face `Google_Sans` and the page loads
Google Sans 400/500 from Google Fonts. Nothing to fix; writing a width to close it is exactly what the
brief forbids.

### P7. `radius/radius-12` is 12px and the project has no token for it. Project finding, open, standing.

`--radius-lg` is 10px and `--radius-xl` is 14px, so the five cards and the CTA band write
`rounded-[12px]`, as `faq.tsx:48` and `features.tsx:17` already do. `radius/radius-999` maps to
`rounded-full` exactly.

### P8. `#e5e7eb` and `--border` are near but not equal, and the instrument raises nothing for it. Project finding, open, standing.

| design states              | project token | project value      |
| -------------------------- | ------------- | ------------------ |
| `border` `#e5e7eb`         | `--border`    | `oklch(0.922 0 0)` |
| `Outline/Border` `#e5e7eb` | `--border`    | `oklch(0.922 0 0)` |

No departure was written for either, on either frame, so the pair is inside the reader's tolerance —
which is the Login run's P10, the Navbar run's P5 and the Features run's P7 measured once more and
found harmless. The matches that are exact: `background`, `Outline/Background` and
`Other colors/white/white-100` `#ffffff` = `--background`; `foreground`, `Outline/Content` and
`Other colors/grey/primary` `#030712` = `--foreground` / `--primary`
(`oklch(0.1296 0.0274 261.69)`).

### P9. The design gives two widths, the content needs a third, and nothing the instrument reads can weigh the breakpoint. Open by construction.

The desktop row needs 5 × 211.2 + 4 × 24 = 1152 of content, plus the wrapper's own 128 and the
banner's 160 = **1440**, so 1440 is the only width at which the desktop frame is exact. `xl` (1280)
was chosen as the flip and measured at both sides: at 1280 the five columns come to 185.6 each and
nothing overflows (`scrollWidth` 1280 = `clientWidth`), and at 1279 the mobile stack is already in
place with its own `32px 16px`. Between 376 and 1279 the page shows the mobile layout and between
1280 and 1439 the desktop one; neither frame is evidence anywhere in that band — every interval the
sampler put there (703, 895, 1151) answers `unevaluable` with the reason quoted above — so the
instrument never weighs the choice, in either direction. This is not a defect in anything; it is the
shape of the evidence.

### P10. "Services 02" has no Desktop/Light frame: it names two of its four variants `Device=Desktop, Mode=Dark`. Design finding.

`get_metadata` on the page answers, for `2683:2562`:

```
<symbol id="2683:2561"  name="Device=Desktop, Mode=Dark"  width="1440" height="824" />
<symbol id="2683:2560"  name="Device=Mobile, Mode=Dark"   width="375"  height="1009" />
<symbol id="2785:3215"  name="Device=Mobile, Mode=Light"  width="375"  height="1009" />
<symbol id="2785:3251"  name="Device=Desktop, Mode=Dark"  width="1440" height="824" />
```

Two Desktop/Dark variants and no Desktop/Light one, in a set whose sibling "Services 01" has all four.
That is why this run took "Services 01" and skipped "Services 02" entirely: a light-theme page has no
desktop frame to build against there. Worth taking to the design — one of `2683:2561` and
`2785:3251` is most likely meant to be `Device=Desktop, Mode=Light`.

## The two controls, on this commit

Both were run against **14ffc3137b**, with the Team design
`https://www.figma.com/design/OeGlUQ32uOTCQS1uxqMzTL/Shadcn-Space?node-id=2683-1097`, by navigating
the same 1440px tab with `external_tanstack_navigate`, calling
`external_design_get({design, page: null, region: null, document: null, limit: 200})` and counting
with `external_design_query({from: 'edges', route, design, where: 'kind == "fom-dom"', limit: 200})`.
Both read **the Figma REST API**, because `document` is null for them by design.

**Negative control — Team design against `/about-us`: 0 of 54 accounted, 0 seated. No regression.**

```
route         /about-us
designSource  the Figma REST API   (readerFormat 1, readerStatus "older", read "stored", age 68112374)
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
designSource  the Figma REST API   (readerFormat 1, readerStatus "older", read "stored", age 68119576)
edges         total 70   states {matched: 70}   unevaluable []
accounted     54         states {on-page: 54}
unpaired      0
regions       [{region: {model: "fom", key: "2683:1097"}, verdict: "done"}]
intervals     width 1440 -> 44 hints; 12 further widths -> 0 hints each
unsent        []
```

`verdict: "done"` on the first call, no repair and no second `get`. Both denominators reproduce the
Footer, Hero, Login, Navbar and Features runs exactly — 66 edge rows on `/about-us` and 70 on `/team`
for one 54-node design, and 44 hints at 1440 on `/team`.

## What I would fix first

1. **I1.** The `<svg>` carries `extent: 0` while every one of its own children carries ~1.01, so an
   icon keeps its seat only when it leads its largest child on geometry by more than a full point.
   That is a one-term handicap applied to exactly the elements a modern page draws icons with, and
   this run shows both failure modes it produces — a seat taken by a 26.67px `<path>` (desktop) and a
   node refused outright (mobile `image`). It is also the cheapest thing on this list to test: the
   `<svg>` already wins on geometry in every case, so whatever `extent` measures, an element whose ink
   its children draw should inherit theirs rather than score zero. Two runs have now filed it.
2. **The departure sentence that follows it.** Independently of how the seat is decided, an `escape`
   whose `observed` says "the page holds that length with min-width and max-width" should read those
   two properties on the element it names: here they are `auto` and `none`, and the length is held by
   `width`. The same sentence's "no token of the project names it" is false of a page whose class is
   `size-8` on a `--spacing` of 4px. `addressed` already knows the finding is not on the node the
   pairing picked; the sentence could say so.
3. **P2, for the maintainer rather than for the instrument.** The design's accents are Tailwind v3's
   hexes and the project is on v4, whose `orange-400` moved 3.89 ΔE. Four of the five survive the
   move and one does not. Either the theme names `#fb923c`, or the design is re-bound to v4's
   palette; nothing a page can write closes it.
4. **Nothing else.** The other nine page findings are the border model, the webfont, two lengths the
   design fixes and the page reaches another way, two token gaps and one design slip — all of them
   measured, all of them open for stated reasons, and none of them a fault in the page.

## The calls, in order

1. `git branch --show-current` and `git log -1` answered `feat/the-services-section-is-built-from-its-design`
   at **2f61a04195**, clean; `pnpm install` in the fresh worktree.
2. `TURBO_CONCURRENCY=70% pnpm exec turbo run dev --filter=design-playground-example -- --port 3045`.
   **The first attempt backgrounded a backgrounded command and the parent exited with code 0 while
   the build was still running**, leaving nothing on 3045; the second attempt was handed to the
   harness directly and printed `ready in 5770 ms`. Listener pid 32117, kept.
3. **Seven Figma MCP calls**: `create_session`, `get_metadata` on the page `90:2109` to find the
   frames, then `get_metadata`, `get_design_context` and `get_variable_defs` for each of the two
   frames. Two screenshots came back with the design contexts and were used as the visual target.
4. The six answers written verbatim to `/tmp/services-run/doc/` and their lengths and djb2 hashes
   taken; every later program rebuilt them as `String.raw` literals with `@@T@@` / `@@S@@`
   placeholders and refused to call anything unless all twelve numbers matched.
5. A placeholder `/services` route; `node node_modules/@conciv/cli/dist/bin.js auth link
   http://localhost:3045/services --json` from the host directory; a Playwright persistent profile at
   `/tmp/services-run/profile` holding two pages at 1440x1000 and 375x900, pid 62027, kept.
   Authorised first time. **The two tabs came back from `list_tabs` in the reverse of the order they
   were opened, again**, so `innerWidth` was read in each before either was trusted:
   `tab_f5688b32…` is 375 and `tab_27ff21ff…` is 1440.
6. `external_design_get` with both URLs and the six answers as `document`, against an empty
   `/services` → `accounted: 60` all `unchecked`, `unpaired: 0`, `served.designSource` the MCP, three
   `unread` entries, `measured [375, 1440, 703, 895, 1151]`; plus `from: 'stated'` for both frames
   (30 each, `unevaluable: []`) and `external_design_components({limit: 30})` before any component was
   written.
7. The six icon exports fetched to `/tmp/services-run/icons` with `curl -sL`, compared path for path
   against Lucide's rendered geometry (`react-dom/server` inside the host package), and left in
   `/tmp`. Nothing was written to `public/`.
8. Build; `external_design_get({repair: true})` and `external_design_check` per region, from the tab
   at that region's own width, across revisions 591–596. One program drove both tabs by passing
   `page: {tab, route}` for the narrow one.
9. `from: 'findings'`, `from: 'edges'`, `from: 'ballots'`, `from: 'observations'` and
   `from: 'unexplained'` for I1 and P1–P2, counted by key presence and with `unevaluable` checked
   empty on every one.
10. One counterfactual, run rather than assumed: `xl:justify-start` on the card row and the button
    group (P1, kept — both `flow` departures closed at revision 594, and the page did not move).
11. One check of my own suspicion, run rather than filed: the mobile `tentative` rows on `2683:2061`
    looked like a 279x108 frame seated on a 41x40 circle; `from: 'edges'` and `from: 'observations'`
    showed it `matched` to the right 277x110 element at `coverLevel 0`, and the two `tentative` rows
    are cover members. **Not filed.**
12. An independent CIEDE2000 computation over `tailwindcss@4.3.3`'s `theme.css` against the design's
    five hexes, which reproduced the instrument's 3.9 for orange and showed why the other four raise
    nothing.
13. The two controls: `external_tanstack_navigate` to `/about-us`, `external_design_get` and
    `from: 'edges'` on `2683:1097`, then the same for `/team`, then back to `/services`.
14. Playwright passes at 1440 and 375 for the geometry table and the icon boxes, and at 375, 1024,
    1279, 1280 and 1440 for the overflow, iframe and outline checks; full-page screenshots at both
    widths, compared against the design's own.
15. `fallow audit --format json --quiet --explain --gate-marker agent` → `verdict: "pass"`,
    `changed_files_count: 2`, 0 dead-code issues, 0 complexity findings, 0 clone groups. Commit
    **14ffc3137b**.
