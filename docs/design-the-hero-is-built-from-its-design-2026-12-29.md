# The hero is built from its design

Eighth acceptance run of the design-pairing instrument, and the first since the twenty-three repairs
that followed the Footer run. The page is `/hero` in `apps/examples/design-playground`, built from
Figma `OeGlUQ32uOTCQS1uxqMzTL`, **Hero Section 02**, frames `2262:8795` (Device=Desktop, Mode=Light,
Type=Default, 1440x780) and `2262:8883` (Device=Mobile, Mode=Light, Type=Default, 375x732), both
passed to `external_design_get` in one array.

Measured against `origin/main` at **fb46696e9f** ("a border colour is read on both sides", #1841).
The branch `feat/the-hero-is-built-from-its-design` was rebased onto it before anything else was
done; `git rebase origin/main` answered `Current branch feat/the-hero-is-built-from-its-design is up
to date`, and `git rev-parse HEAD` answered `fb46696e9feb74825ca7497229444a26441f6e9a`. Every number
below was read off a live call against `http://localhost:3053/hero`, in two headless authorised
pages at 1440x1000 and 375x900.

The **Mode=Dark** variants of both frames and the **Type=Menu** variants exist in the same component
set and were **not built and not measured**. They are out of this run's scope; the page renders in
the light theme with the menu closed.

## Instrument or page?

**7 of 20 findings are the instrument talking about itself. 13 are about the page or the design.**

|                                                | FAQ (#1812) | Testimonials | Bento   | Footer | this run                   |
| ---------------------------------------------- | ----------- | ------------ | ------- | ------ | -------------------------- |
| findings, instrument / page                    | 13 / 8      | 11 / 10      | 8 / 10  | 8 / 11 | **7 / 13**                 |
| page faults the instrument found and I closed  | 0           | 3            | 4       | 2      | **4**                      |
| departures at the end, both frames             | 1           | 1            | 73      | 0      | **2 + 0**                  |
| departures carrying `departure: null`          | —           | —            | 43      | 0      | **0 at the end, 8 during** |
| hints at an evidential width, at the end       | 0           | 40 + 40      | 40 + 40 | 0 + 0  | **67 + 56**                |
| `unserved` / `unanswered` on the final `get`   | 24 / 2      | 8 / 2        | 0 / 0   | 0 / 0  | **0 / 0**                  |
| widths or heights written to close a departure | 0           | 0            | 0       | 0      | **0**                      |

**The brief predicted more departures, and the hint count is where the prediction landed.** The
footer's two frames answered 15 and 14 hints at their evidential widths. This run's answer **67 and
56**, four times as many, on a section of comparable size. #1838 is visible in the shape of them as
well as the count: a `flow` answer now spells all four properties it states, and the string it
answers with on a node the page does not lay out as a flex container is
`"axis=unread, wrap=unread, align=unread, justify=unread"` — four separate verdicts, where before
there was one. Six of this run's page faults were found by exactly that string.

**Four of this run's thirteen page findings were page faults the check named and I closed**, and
three of the four were invisible to me at both widths: a navbar whose stated white fill I had
omitted, which only the pixel pass could see because the page still _looked_ white; eight elements
the design states as flex rows that I had left as inline boxes; and four avatars the design gives a
2px stroke and I had given a `ring`, which is a box-shadow and not a border.

## Verdict, GOSPA and intervals at both widths

Final `external_design_check`, one region each:

```
2262:8795  Device=Desktop, Mode=Light, Type=Default    verdict "broken"
  pairing  {read: "stored", revision: "337"}
  quality  {score: 0.8220072105647547, distance: 22.961069837146646, nodes: 129,
            seated: 120, kept: 120, localisation: 18.461069837146646,
            missed: 9, invented: 0, fit: 0.8461577513571114, decided: 0.7450455217999427}
  departures 2   {escape background-color suspect "design"; gap 2262:8857 suspect "page"}
  tentative 4    lost []    unpaired 9
  measured [375, 1440]    unserved []    unanswered []

2262:8883  Device=Mobile, Mode=Light, Type=Default     verdict "unsettled"
  pairing  {read: "stored", revision: "338"}
  quality  {score: 0.7598557410488529, distance: 28.5771668151865, nodes: 119,
            seated: 110, kept: 110, localisation: 24.0771668151865,
            missed: 9, invented: 0, fit: 0.7811166653164866, decided: 0.7304371062788042}
  departures 0   tentative 9    lost []    unpaired 9
  measured [375, 1440]    unserved []    unanswered []
```

`intervals` on the final `external_design_get` (`limit: 40`, `repair: true`), one call per region
from the page at that region's own width:

```
2262:8795  governs 1440-end   width 1440  hints 67 (40 held, 27 left)
                              {flow: 21, fill: 6, escape: 6, media: 4, growth: 1, gap: 1, painted-by: 1}
                              unevaluable 0   unserved []   unanswered []   pending []
2262:8883  governs 375-1439   width 375   hints 56 (40 held, 16 left)
                              {flow: 20, painted-by: 7, escape: 5, media: 4, pad: 1, control: 1, growth: 1, gap: 1}
                              unevaluable 0   unserved []   unanswered []   pending []
transportCut  8 widths each, e.g.
  {width: 416, instead: 1440, reason: "the reading at this width did not fit in what one page reply
   may carry, so the page never sent it"}
```

`measured` is reproducible. Two consecutive pinned checks of the desktop region with nothing between
them answer byte-identically:

```
design_check(2262:8795, pin: true)  rev 337  score 0.8220072105647547  measured [375,1440]  unpaired 9
design_check(2262:8795, pin: true)  rev 337  score 0.8220072105647547  measured [375,1440]  unpaired 9
```

Both frames are evidential at their own width and no other width was sampled into `measured`, which
is why neither region carries the `unevaluable` entries the footer run's eight sampled widths
produced. The eleven-to-eight `transportCut` rows are the widths that were sampled and never
reached the caller, and the tool says so in its own words rather than leaving a reader to find out.

**One warning for the next run, which cost this one 28 unpaired nodes.** The first pairing was made
by a single `external_design_get` holding **both** frames, called from the 1440px tab. The mobile
region then seated 84 of 112 nodes and the whole mobile `Navbar` subtree — eight nodes — came back
`orphan`. Re-running `external_design_get` **once per region, each from the tab at that region's own
width**, took mobile from 84/112 seated to 110/119 and from 9 departures to 0, on the same page.
Pass both frames to learn what the design states; pair each frame from a page that is actually at
its width.

## What was built

`/hero` renders the section as a navbar (mark, a six-item pill, a dark CTA at desktop; mark and a
round menu button at mobile) over a banner: a two-line headline whose second half is an italic
serif, a centred paragraph, a Get Started button beside four overlapping avatars and five stars, and
below them a rule-flanked line of copy over five brand marks. One file,
`apps/examples/design-playground/src/routes/hero.tsx`, 560 lines, of which 431 are the path data the
design itself exported for six marks and a star. Four avatar photographs were downloaded from the
image fills' expiring links into `apps/examples/design-playground/public/hero/`, because
`obtains.expires` says in so many words that Figma serves an image fill from a link it expires after
no more than 14 days.

No font was added: `__root.tsx` already loads Google Sans and Instrument Serif, which are the two
families the headline states.

**No width and no height is written in any class, bracket or `calc`.** A scan of the file for `w-[`,
`h-[`, `size-[`, `max-w-[`, `min-w-[` and `calc(` returns nothing. The numbers in the file are:

- `width`/`height` attributes on the six exported marks (`147x40`, `133x32`, `146x32`, `135x32`,
  `150x32`, `154x32`), the star (`16x16`) and the two rules (`171x2`, `211x2`) — each the intrinsic
  size its own `<svg>` export carries, verbatim from `from: 'drawn'`;
- `width={40} height={40}` on each avatar `<img>`. **This is the one place the file writes a box the
  asset does not carry**: the source photographs are 500x500 and the design renders them at 40. It is
  an attribute and not a class, there is no relationship in the design to derive 40 from, and it is
  recorded here rather than hidden;
- `size-4` on the three lucide icons, which is the playground's own convention (`team.tsx:73`,
  `pricing-01.tsx:74`) and is the 16x16 the design states;
- `gap-[1.6px]` between the five stars, `tracking-[-1px]` / `lg:tracking-[-1.5px]`, `text-[96px]`,
  and `blur-[100px]` / `lg:blur-[150px]` on the glow — one-off geometry and type, no box.

Every place the design fixes a layout dimension is a relationship instead:

- the section insets are two nested paddings as the design draws them — the banner takes
  `px-4 py-12 lg:p-20` and the inner frame `lg:px-16`, which is 1440 - 160 - 128 = **1152**, and
  375 - 32 = **343**;
- the navbar spreads with `justify-between` over `lg:px-16` inside `lg:px-20`, which puts the mark
  at **144**, the pill at **463** and the CTA's right edge at **1296** — the design states 144, 463
  and 1296;
- the headline's break is the design's own content and not a width: the desktop frame states
  `"Building bold brands\nwith thoughtful design"` and the mobile frame states the same words with no
  break, so the page writes `Building bold brands<br className="hidden lg:block" /> with …` and the
  break exists only where the desktop frame governs. The paragraph does the same after `tailored`;
- the brand strip is `gap-6` with `lg:justify-between`, which lands the five marks at
  **24 / 253.77 / 496.53 / 728.3 / 974.4** inside the desktop frame — the design's own drawing, to
  the hundredth (see P7 for why that is not the gap the design _states_) — and at mobile
  `overflow-hidden` with `shrink-0` reproduces the design's deliberate overflow at
  **24 / 181 / 351 / 510 / 684** against a stated 24 / 181 / 351 / 510 / 683.33;
- the mobile-only wrapper the design draws around the whole frame is `flex w-full flex-col
  items-start lg:contents`, so at desktop it has no box at all, and the mobile-only wrapper around
  the headline is the same shape.

Measured against the frames, after the four page fixes below:

|             | design @1440     | page @1440           | design @375     | page @375       |
| ----------- | ---------------- | -------------------- | --------------- | --------------- |
| root        | 1440x780 @0,0    | 1440x781 @0,0        | 375x732 @0,0    | 375x732 @0,0    |
| navbar      | 1440x80 @0,0     | 1440x80 @0,0         | 375x76 @0,0     | 375x76 @0,0     |
| banner      | 1440x700 @0,80   | 1440x701 @0,80       | 375x656 @0,76   | 375x656 @0,76   |
| headline    | 882x192 @279,160 | 876.6x193 @281.7,160 | 343x144 @16,124 | 343x144 @16,124 |
| paragraph   | 760x48 @340,376  | 646.4x48 @396.8,377  | 343x80 @16,284  | 343x80 @16,284  |
| mark        | 147x40 @144,20   | 147x40 @144,20       | 147x40 @16,16   | 147x40 @16,16   |
| brand strip | 1152x64 @144,636 | —                    | 343x56 @16,628  | 343x56 @16,628  |

`scrollWidth` equals `clientWidth` at 375 and at 1440, so nothing overflows the viewport. The two
desktop text boxes that disagree are P8.

## Instrument — 7

### I1. Variables are unreadable with the token in use. Known, unchanged, not a code defect.

`unread`, on every call of the run, in full:

> "a bound variable arrives on a node as a variable id and not as a name, so a design source that
> cannot spell that id reads which property the design binds and never what it binds it to, and no
> rung of the naming ladder can match it against a token the project names; this read carried no
> variables table to spell them with, because it answered the design at
> OeGlUQ32uOTCQS1uxqMzTL/2262:8795: Figma answered 403: Invalid scope(s): current_user:read,
> file_comments:read, file_comments:write, file_content:read, file_metadata:read,
> file_versions:read, library_assets:read, library_content:read, team_library_content:read,
> file_code_connect:write, file_dev_resources:read, file_dev_resources:write,
> private_sandbox:connect, folders:read, webhooks:read, webhooks:write. This endpoint requires the
> file_variables:read scope could not be reached, so all 37 of the variables the 70 binding nodes of
> this design state are unnamed here and the design is read as binding nothing at all"

`instead` names `{mcp: "plugin:figma:figma", calls: ["get_metadata", "get_design_context",
"get_variable_defs"], file: "OeGlUQ32uOTCQS1uxqMzTL", node: "2262:8795", pass: "document",
tools: ["design_get", "design_query from: 'stated'"]}`. Only the maintainer can re-scope that token.
Worked around as the brief said: `external_design_query from: 'stated'` named every fill, stroke,
radius, type style and auto-layout rule of both frames (90 and 75 rows, `unevaluable: []` on both)
against the project's own tokens with its ΔE prose, and **no token was invented**. `served` answered
`{readerFormat: 1, readerStatus: "current", designSource: "the Figma REST API", age: 0,
read: "fresh"}` on the first call and nothing answered `unreached`.

### I2. A gradient's shape is not read: a radial gradient is reported as a linear one at angle zero. NEW.

`2262:8882` (Rectangle 1896, the hero glow) reads from `from: 'stated'` as:

```json
{
  "layer": "gradient",
  "angle": -1.3473863947061867e-7,
  "stops": [
    {"color": "#38bdf81a", "alpha": 0.1, "at": 13},
    {"color": "#ffffff", "alpha": 1, "at": 54},
    {"color": "#fcd34d1a", "alpha": 0.1, "at": 90}
  ]
}
```

`Object.keys(fills[0])` is exactly `["layer", "angle", "stops"]`. An angle of -1.3e-7 reads as a
horizontal linear gradient. The same node's `from: 'drawn'` export says what it actually is:

```svg
<radialGradient id="paint0_radial_2262_8882" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse"
  gradientTransform="translate(300 567) scale(1440 534)">
  <stop offset="0.13294" stop-color="#38BDF8" stop-opacity="0.1"/>
  <stop offset="0.535" stop-color="white"/>
  <stop offset="0.90032" stop-color="#FCD34D" stop-opacity="0.1"/>
</radialGradient>
```

An ellipse centred on the rect's left edge at its vertical middle, with radii equal to the rect's
own width and height. And `2262:8854` (Rectangle 36, one of the two rules), which **is** linear,
reads identically in shape — `{"layer": "gradient", "angle": 0, "stops": [...]}` — against its
export's `<linearGradient x1="171" y1="1" x2="8.74228e-08" y2="0.999985">`.

So the row commits to describing the gradient — it carries every stop with its offset and its ΔE
prose — and the one field that would tell a reader which of the two it is does not exist. A page
built from `stated` alone paints a horizontal linear wash where the design draws a radial one, and
the centre and the two radii are unreadable from the row at all. Measured consequence: the
`unexplained` channel reports **84359 of 161408 weighed pixels differing** at `2262:8822`, the frame
the glow sits under, and says `honoured`, because no statement describes it.

**What would show this is not an instrument finding.** That `drawn` is the intended channel for a
vector's paint and `stated` is not meant to describe it. It does not hold: `stated` carries the
stops, their offsets, their alpha and a per-stop naming verdict for this exact node, and it carries
an `angle` whose value for a radial gradient is a category error rather than an absence.

### I3. A text node's style runs are collapsed to one, and the second run disappears. NEW.

The headline `2737:8431` is one text node. `from: 'stated'` reports its `text` as:

```json
{"content": "Building bold brands\nwith thoughtful design", "case": "original",
 "family": "Google Sans", "style": "Medium", "postScript": "GoogleSans-Medium", "weight": 500,
 "size": {"px": 96, ...}, "lineHeight": {"px": 96, ...}, "letterSpacing": {"px": -1.5, ...},
 "italic": null, "align": {"horizontal": "center", "vertical": "top"}}
```

`'italic' in text` is **true** and its value is `null` — counted by key presence, not by reading an
absent key as null. The same node through `get_design_context` on the Figma MCP:

```jsx
<p className="text-[96px]">
  <span className="leading-[96px]">{`with `}</span>
  <span className="font-['Instrument_Serif:Italic'] italic leading-[96px] tracking-[-1.5px]">thoughtful design</span>
</p>
```

Two families and two slants in one node; the row states one family, one style and `italic: null`.
The mobile headline `2262:8900` is the same node in the mobile frame and reports the same way. A
page built from the row alone sets the whole headline in Google Sans Medium upright, which is what
four of the five words of this design's largest element are _not_. The screenshot settled it here —
the same way the footer run's P2 was settled — but a reader who trusts the row has no way to know.

### I4. An `escape` row for a real page fault names neither side's value. NEW, and the counterfactual was run.

The four avatars answered, at both widths:

```json
{
  "kind": "escape",
  "target": {"model": "dom", "key": "…/BgMobQ@user-01"},
  "design": {"model": "fom", "key": "2262:8840"},
  "property": "border-width",
  "states": {"authored": "nothing-nameable"},
  "built": {"authored": "nothing-nameable"},
  "read": null,
  "departure": null,
  "why": "the project names no border token, so border-width has none to use",
  "suspect": "undecided"
}
```

Four such rows on each frame, and they are what held the mobile region at `verdict: "broken"` with
nothing else wrong anywhere.

Nothing in that payload says what the page does or what the design states. `states` and `built` both
read `nothing-nameable`, which reads as _the two sides agree that neither is nameable_; `read` and
`departure` are null; `suspect` is `undecided`; and `why` is a sentence about the project's token
table. #1831 held — a departure with nothing to attribute does say `undecided` — and the row is
still unreadable.

**The counterfactual, run rather than assumed.** The page had `ring-2 ring-background` on each
avatar, which is a box-shadow and writes no `border-width` at all. Changing one class to
`border-2 border-background` and re-pairing:

```
before   verdict "broken"      departures 4   quality 0.7598558094685884
after    verdict "unsettled"   departures 0   quality 0.7598557410488529
         computed border-top-width "2px", border-top-color "oklch(1 0 0)", box 40
```

So the row **was** a true page fault — the design states a 2px stroke and the page wrote none — and
every word of its payload was about the project's naming rather than about that fact. This is the
finding: not that the departure is wrong, but that a reader holding it cannot act on it. What it
would need to say is that the design states `border-width: 2px` here and the page computes `0px`.

### I5. A `gap` the design's own `justify: "between"` makes inert is weighed, and the page is named suspect. NEW.

`2262:8857` (Frame 24, the brand strip) states `gap: 120` and `justify: "between"`, and the
departure that survives to the end of the desktop run is:

```json
{
  "kind": "gap",
  "target": {"model": "dom", "key": "…/4fx8ug/p4sW5w"},
  "design": {"model": "fom", "key": "2262:8857"},
  "amount": {"token": "--spacing", "as": "calc(var(--spacing) * 30)"},
  "axis": "row",
  "suspect": "page"
}
```

with the reading `{"answered": "scored", "verdict": "violated", "observed": "24px"}` and the source
place `{"file": "src/routes/hero.tsx", "line": 545, "column": 15, "component": "div"}`.

The design's own drawing does not use 120. `get_metadata` on the same frame places the five marks at
x = 24, 253.77, 496.53, 728.3, 974.4 with widths 133, 146, 135, 149.33, 153.6, so the drawn spacing
is **96.77** at every one of the four gaps. Figma ignores `itemSpacing` when the primary-axis
alignment is `SPACE_BETWEEN`; the stated 120 is dead data that the frame itself never applies.

Writing it would break the picture: 716.93 of marks plus four 120px gaps is 1196.93 inside a
1104-wide content box, so the row would overflow by 93px. The page writes `gap-6` with
`lg:justify-between`, which lands every mark on the design's own x to the hundredth, and is told it
is the suspect for it.

The reading has everything it needs to know better — it reads `justify` on the same node, and #1838
is why it now does. Two steps would close it: not weighing a `gap` the stated alignment makes inert,
or weighing the drawn spacing rather than the stated one. Either way `suspect: "page"` is the wrong
attribution on this node.

### I6. Three design nodes with exact counterparts seat one level down at the mobile frame, two of them onto one element. NEW.

The mobile frame states three nested boxes and the page renders four, three of which are exact:

| design                       | box           | page element                   | box           |
| ---------------------------- | ------------- | ------------------------------ | ------------- |
| `2262:8883` root             | 375x732 @0,0  | `main` (`hero.tsx:449`)        | 375x732 @0,0  |
| `2262:8884` Frame 2087328276 | 375x732 @0,0  | wrapper `div` (`hero.tsx:450`) | 375x732 @0,0  |
| `2262:8895` banner           | 375x656 @0,76 | `section` (`hero.tsx:488`)     | 375x656 @0,76 |

A 3-for-3 assignment exists at zero cost. The solve took a different one:

```json
{"leftKey": "2262:8883", "rightKey": "src/routes/hero.tsx:450:7", "state": "matched", "relation": "contains"}
{"leftKey": "2262:8884", "rightKey": "src/routes/hero.tsx:488:9", "state": "matched", "relation": "part-of"}
{"leftKey": "2262:8895", "rightKey": "src/routes/hero.tsx:488:9", "state": "matched", "relation": "part-of"}
```

The root is read on the wrapper, and the wrapper and the banner are both read on `<section>` —
two design nodes sharing one seat, one of them a 375x732 node on a 375x656 element. `<main>` carries
nothing. The desktop frame seats the same three correctly (`2262:8795` → `hero.tsx:449:5`
`relation: "equivalent"`, `2262:8821` → `hero.tsx:488:9` with the glow div carried onto its cover at
`coverLevel: 1`), so it is not the page's shape that defeats it.

It costs no departure here, because the alignment the design states on the root (`center`) and on
the wrapper (`start`) happen to be what the elements they landed on do. That is luck. Any statement
on either node is being read on the wrong box, and a disagreement would be filed against the wrong
element.

### I7. GOSPA is bit-identical across three revisions that changed what the page paints. Standing — the Footer run's I9, sharper.

Three consecutive repaired pairings of the desktop region, with a real paint edit between each:

```
revision 335  score 0.8220072105647547   (before: navbar has no background)
revision 336  score 0.8220072105647547   (after: bg-background on <header>, glow clipped)
revision 337  score 0.8220072105647547   (after: glow unclipped so it bleeds over the navbar as the design's does)
```

Sixteen identical digits across two edits the pixel pass measured — the logo crop's `differing` went
921 → 1058 across them, and the live disc went from `rgb(47,52,61)` to `rgb(3,7,18)` and back to
`rgb(46,51,61)`. `seated`, `kept`, `missed` and `invented` do not move either, which is the
documented reason: `quality` is GOSPA over the seats a pairing took and refused, and the seats did
not change. That is consistent, and it is still the case that **GOSPA is not a number to read a
paint repair by**, and three runs in a row have now used it as one. The footer run moved it by
-1.6e-6 on a paint fix; this run moved it by zero.

## Page or design — 13

### P1. The navbar's stated white fill was missing, and only the pixel pass could see it. Page fault, found, closed.

`2683:5003` (Navbar) states `fills: [{color: "#ffffff", alpha: 1, named: {names: "utility",
className: "bg-background", deltaE: 0.014422040254106745}}]` and I had written no background on
`<header>`. The page still _looked_ white, because the body is white. What gave it away was a crop:

```json
{
  "design": {"model": "fom", "key": "I2683:5003;2821:4537;2743:1605"},
  "box": {"x": 144, "y": 20, "w": 40, "h": 40},
  "pixels": 1600,
  "differing": 921,
  "says": "unscored"
}
```

with `pixels.saw: "differences"` and `expectedByChance: 1.1802458640455685e-107` on the logo's black
disc. Sampling the live page at that disc answered `rgb(47,52,61)` where the design states `#030712`
= `rgb(3,7,18)`, and a probe proved the token is exact: a div painted
`oklch(0.1296 0.0274 261.69)` and one painted `#030712` both screenshot as `[3,7,18]`.

The cause was the glow. `<section>` is `relative isolate` and `<header>` is not positioned, so the
section's whole group paints above the header, and the glow's `blur-[150px]` spreads 150px past the
section's top edge and over the navbar. The design has the same overlap and solves it in paint order
— its glow is above everything in the frame, and the navbar's own opaque fill is what stands between
it and the mark. Closed by writing the fill the design states.

The pixel evidence after the fix: the disc reads `rgb(3,7,18)` with the glow clipped and
`rgb(46,51,61)` with it unclipped. The design's own 1440px render reads `rgb(31,39,53)` there, so
the unclipped page is the closer of the two and the page ships unclipped. That residual is P9.

### P2. Eight elements the design states as flex rows were inline boxes. Page fault, found by #1838, closed.

The six navbar pill items and the two round arrow buttons each state
`{"axis": "row", "wrap": "none", "align": "center", "justify": "center"}`, and the check answered:

```json
{
  "kind": "flow",
  "states": {"align": "center", "axis": "row", "justify": "center", "wrap": "none"},
  "answer": {
    "answered": "scored",
    "verdict": "advisory",
    "observed": "axis=unread, wrap=unread, align=unread, justify=unread"
  }
}
```

`ITEM` was `rounded-full px-4 py-2 …` with no `flex`, and the two circles were
`<span className="rounded-full bg-background p-2">`. Nothing about the picture differed — the
pixels under those readings were `saw: "nothing"` or `saw: "undistinguished"` — but the page was
stating nothing where the design states four things. Closed by giving all eight
`flex items-center justify-center`.

**This reading does not exist before #1838.** An answer that rested on the axis alone would have
reported `observed: null` or the axis and stopped.

### P3. Six containers disagreed with the design about `align` or `justify`. Page fault, found, closed.

Six `flow` departures, three at each width, each `suspect: "page"` and each correct:

| design node                  | states                   | page had                                      |
| ---------------------------- | ------------------------ | --------------------------------------------- |
| `2262:8844` Frame 65         | column / start / start   | `flex flex-col gap-1` (stretch)               |
| `2262:8845` Frame 278        | row / start / start      | `flex items-center`                           |
| `2262:8852` Frame 147        | column / start / start   | `flex w-full flex-col` (stretch)              |
| `2262:8884` Frame 2087328276 | column / start / start   | `flex w-full flex-col` (stretch)              |
| `2262:8899` Frame 2087328264 | column / start / start   | `flex w-full flex-col gap-1` (stretch)        |
| `2262:8904` Frame 294        | column / center / center | `flex flex-col items-center` (justify normal) |

Closed with `items-start` on five and `justify-center lg:justify-start` on the sixth. These six are
the same class of finding as P2 and the same fix landed them: the whole statement is weighed now,
not the axis.

### P4. The four avatars had no border at all. Page fault, found, closed.

The full account is I4. The design gives each `Avatars` instance
`{"align": "outside", "weight": {"px": 2}, "paints": [{"color": "#ffffff"}]}`; the page had
`ring-2 ring-background`, which paints the right pixels and writes no `border-width`. Closed with
`border-2 border-background`, which took mobile from `broken` to `unsettled`. The one nuance the
design states and CSS does not reproduce exactly is `align: "outside"`: Figma keeps the 40x40 box
and paints the ring outside it, and a border-box border keeps the 40x40 box and paints it inside, so
the photograph is 36 across on the page and 40 in the design. The discs, their overlap and the row's
136px are identical.

### P5. `#f3f4f6` against `--secondary` — the design is named as the suspect, correctly. Design fault, standing.

The one departure of the desktop frame that is about colour:

```json
{"kind": "escape", "design": {"model": "fom", "key": "I2683:5003;2683:3313"},
 "property": "background-color",
 "states": {"authored": "nothing-nameable"},
 "built": {"authored": "token", "token": "--secondary"},
 "read": {"token": "--secondary", "property": "background-color", "declared": "var(--secondary)"},
 "departure": {"renders": "oklch(0.97 0 0)", "suspect": "design"},
 "why": "the design states #f3f4f6 for background-color and the page renders oklch(0.97 0 0), a
  colour the project names --secondary for; the project names no color token within 1 delta E of
  #f3f4f6, the nearest it names being --secondary at 1.1 delta E, so there are two steps that close
  it: a color token of #f3f4f6 the theme does not name yet, or the design taking --secondary, which
  sits within one notation of #f3f4f6 and renames the value rather than repainting it, and the
  design states #f3f4f6 through no variable of its own while the theme does name the colour the page
  renders, so the design is the side more likely wrong, and the page builds background-color at this
  element from --secondary, declared var(--secondary)",
 "suspect": "design"}
```

The token set is closed, so no token was added and the page renders `--secondary`. **This is the
footer run's I8 closed.** The footer's `border-color` reading said in so many words that "the page
was not read for border-color, so neither a departure nor an agreement is established here"; here
the page _is_ read, the departure _is_ established, both sides are named, and `suspect` falls on the
design with the reason spelled out. #1841 is visible in the same place: the navbar pill items state
a 1px `#e5e7eb` stroke, the page writes `inset-ring-1 inset-ring-border`, and no departure is
reported — an agreement, which the footer run could not have obtained.

### P6. The logo's first two letters knock out of the mark, and the export is the only place that says so. Project finding.

`from: 'stated'` reports `I2683:5003;2821:4537;2743:1617` (the wordmark) as one vector with one
`#030712` fill. The exported bytes disagree: of the Logo export's fourteen `fill` attributes, **two
are `fill="white"`**, and they are the `sh` that sits over the black disc. This is the footer run's
P2, recorded there, and it is why this run carried each glyph's own fill — `className="fill-background"`
on the two the asset paints white and `fill="currentColor"` under `text-card-foreground` on the other
eleven — and shipped the knockout correct on the first build. Worth knowing before the next run
flattens a mark to one colour.

### P7. The design states a gap its own drawing does not use. Design fault, standing.

`2262:8857` states `gap: 120` under `justify: "between"` and draws 96.77 at every gap. The full
account, including why writing 120 would overflow the row by 93px and why the instrument names the
page as suspect for it, is I5. The page takes the drawing.

This is the third run to record this family — the Testimonials run's P4 and P5 and the Bento run's
P6 were Figma's `space-between` against CSS on a gap, and the Footer run's P5 was on a placement.
It is the first time the channel built to read it has answered, and the first time it has named a
side.

### P8. Two text boxes the design fixes and the page hugs. Open, no width written.

|                       | design                                | page                 |
| --------------------- | ------------------------------------- | -------------------- |
| headline `2737:8431`  | 882x192 @279,160, `sizing: fixed/hug` | 876.6x193 @281.7,160 |
| paragraph `2262:8830` | 760x48 @340,376, `sizing: fixed/hug`  | 646.4x48 @396.8,377  |

The glyphs land in the same place. Measuring the rendered line boxes gives 646 and 513 on the page,
and sampling the design's own 1440px render gives line runs of ~654 and ~516, so the two sides draw
the same two lines; the design's node is simply a 760-wide box holding a 654-wide line because
somebody set it to a fixed width, and the page's `<p>` is a centred flex item that hugs its text.

Closing it means writing 760 and 882. **Not done, and it stays open.** Neither number is derivable
from anything the design states, and pinning them is exactly what the brief forbids — the page would
then match both frames by holding two numbers rather than by being fluid between them.

### P9. The glow cannot be reproduced from what the design states, and its extent cannot be written. Open.

The design's `Rectangle 1896` is 1440x534 at y+23 inside a 700-tall banner at desktop, and 375x454
at y+30 inside a 656-tall banner at mobile, with `opacity: 0.8` and a layer blur of radius 300 and 200. Its gradient is radial and `stated` says it is linear at angle zero (I2).

The page renders it as `absolute inset-0` over the banner with the radial gradient read off the
`drawn` export —
`[background:radial-gradient(100%_100%_at_0%_50%,#38bdf81a_13.3%,#ffffff_53.5%,#fcd34d1a_90%)]`,
`opacity-80`, `blur-[100px] lg:blur-[150px]`. **The extent is the banner's and not the design's**,
because 534 and 454 are heights and the rule is that no height closes a departure.

What it costs, measured: `unexplained` reports **84359 of 161408** weighed pixels differing at
`2262:8822` and **53100 of 68812** at `2262:8823`, both `says: "honoured"` — the channel saying in
its own words that something differs here that no statement describes. Sampling both renders at the
same points:

|                         | design @1440     | page @1440       |
| ----------------------- | ---------------- | ---------------- |
| logo disc (164,40)      | rgb(31,39,53)    | rgb(46,51,61)    |
| navbar mid (300,40)     | rgb(247,253,255) | rgb(253,254,254) |
| heading stroke, darkest | rgb(3,7,18)      | rgb(3,7,18)      |

The glow is weaker and differently hued on the page than in the design, and the headline is pure
black on both, which is how the paint order was settled: a glow painted over the headline at the
alpha its stops state would wash it, and the design's darkest heading pixel is exactly `#030712`.

### P10. The mobile brand strip overflows its frame by design, and the page reproduces it exactly. Page finding, closed.

`2262:8928` (Frame 145) is 343 wide, `fill/hug`, and holds five marks that run to x=836. The first
build let flex shrink them, which is what the first mobile screenshot shows. `shrink-0` on each
mark and `overflow-hidden` on the row puts them at 24 / 181 / 351 / 510 / 684 against a stated
24 / 181 / 351 / 510 / 683.33 — the third of a pixel is the export rounding 153.6 up to 154 in its
own `width` attribute.

### P11. The local component proposals are these marks in a different paint. Project finding.

`from: 'drawn'` proposes `Logo`, `Logo55`, `Logo51` and `Logo8` from `src/routes/contact.tsx`, each
`{"names": "component", "matched": "name", "tier": "app", "exported": null, "importLine": null}`,
and refuses the two marks Figma named `Frame` with
`{"names": "export", "name": "Frame", "pkg": "lucide-react", "reason": "A Figma layer type alone
does not identify a component."}` — the floor the footer run's I7 correction established, working.

The proposals are right about the shapes and wrong about the paint: `contact.tsx` draws all four
with `fill="currentColor"` on all 49 paths, monochrome, where this design states two-tone marks
(`#FB923C`, `#2DD4BF`, `#38BDF8`, `#EF4444`, `#3B82F6` beside `#030712`). They are also not
exported, which `exported: null` and `importLine: null` say correctly. So the page declares its own
from the `drawn` bytes, which is what `obtain` with `local` instructs, and the dark paths take
`currentColor` under `text-card-foreground` while the accents keep the design's literal — the
nearest token the project names to `#fb923c` is `--color-orange-400` at **ΔE 3.86**, so there is
nothing to name them with and nothing was invented.

### P12. The Dark and Type=Menu variants are out of scope. Stated, not hidden.

Both frames belong to a component set with Mode=Dark and Type=Menu variants. The page is built in
the light theme with the menu closed and was never measured against them. The playground's
`styles.css` carries a `.dark` block, so the dark work is a theme toggle and a second pair of checks
rather than a rebuild; the menu variant is a panel the mobile button does not open yet.

### P13. Nine design nodes stay unpaired at each frame, and every refusal now names who took the seat. Open, correctly.

Desktop's nine, with their `refusedWhy` and `reasonDetail`:

```json
{"leftKey": "I2683:5003;2821:4537;2743:1617", "state": "orphan", "refusedWhy": "contested",
 "reasonDetail": {"contestedBy": [{"candidateKey": "…/RkoEDw/PTBM_w",
   "leftKey": "I2683:5003;2821:4537", "reason": "carried"}], "eccentricity": 1.9268856127780232}}
{"leftKey": "2262:8859", "refusedWhy": "contested",
 "reasonDetail": {"contestedBy": [{"candidateKey": "…/Wx-9Pw/a6iR8w", "leftKey": "2262:8858", "reason": "carried"},
                                  {"candidateKey": "…/Wx-9Pw/HiwxJQ", "leftKey": "2262:8858", "reason": "carried"}],
                  "eccentricity": 0.44978644792834455}}
{"leftKey": "2262:8881", "refusedWhy": "unjoined", "reasonDetail": {"eccentricity": 0.8394556070447186}}
{"leftKey": "2262:8882", "refusedWhy": "contested",
 "reasonDetail": {"contestedBy": [{"candidateKey": "…@user-02", "leftKey": "I2262:8841;2005:67991", "reason": "vote"},
                                  {"candidateKey": "…@user-03", "leftKey": "I2262:8842;2005:67995", "reason": "vote"}],
                  "eccentricity": 0}}
{"leftKey": "I2683:5003;2683:3326;2570:1436;2425:4194", "refusedWhy": "crowded", "reasonDetail": {"eccentricity": 0}}
```

**This closes the footer run's I4.** There, a container was refused `contested` and the refusal named
neither contestant, and a reader had to go to `from: 'ballots'` to learn who. Here every `contested`
refusal carries `contestedBy` with the candidate, the design node that took it and whether it took it
by vote or by carry. #1839 landed.

What the nine are, in substance: the wordmark inside the Logo instance, which a browser draws as
twelve `<path>` siblings and the design draws as one node — the footer run's P3, unchanged and
unclosable short of a single-path export; four single-vector children of brand marks whose parent
instance took the seat first; the glow, whose cover tied with two avatars at `eccentricity: 0`; and
three `crowded` refusals on the 6.67px `Vector` inside each `arrow-up-right`. The mobile frame's nine
are the same shapes. They are why neither region answers `done` and why `missed` is 9 on both.

## The two controls, on this commit

Both were run against **fb46696e9f**, with the Team Section design
`https://www.figma.com/design/OeGlUQ32uOTCQS1uxqMzTL/Shadcn-Space?node-id=2683-1097`, by navigating
the same 1440px tab with `external_tanstack_navigate`, calling
`external_design_get({design, page, region: null, document: null, limit: 200})` and counting with
`external_design_query({from: 'edges', route, design, where: 'kind == "fom-dom"', limit: 200})`.

**Negative control — Team design against `/about-us`: 0 of 54 accounted, 0 seated. No regression.**

```
route      /about-us
edges      total 66   states {orphan: 66}   unevaluable []
accounted  54         states {unmatched: 54}
unpaired   66
regions    [{region: {model: "fom", key: "2683:1097"}, verdict: "unsettled"}]
intervals  width 1440 -> 1 hint, kind "setup"; 18 further widths -> 0 hints each
unsent     []
```

Every one of the 66 `fom-dom` edges is `orphan` and `unevaluable` is empty, so the count establishes
itself. **Nothing above zero. The maintainer's verified zero holds.**

**Positive control — the same design against `/team`: 54 of 54 on-page, 70 of 70 edges matched.**

```
route      /team
edges      total 70   states {matched: 70}   unevaluable []
accounted  54         states {on-page: 54}
unpaired   0
regions    [{region: {model: "fom", key: "2683:1097"}, verdict: "done"}]
intervals  width 1440 -> 46 hints; 11 further widths -> 0 hints each
```

`verdict: "done"` on the first call, no repair and no second `get`. Both denominators reproduce the
footer run's exactly — 66 edge rows on `/about-us` and 70 on `/team` for one 54-node design, because
an edge row is written per design node _and_ per cover member carried onto the page.

**And #1837 was exercised directly.** A `where` over a column `edges` does not carry now fails by
name instead of answering a confident zero:

```
external_design_query({from: 'edges', route: '/team', …, where: 'fomKey == "2683:1097"'})
  -> unknown column "fomKey" in where for edges. Available columns are kind, leftObject,
     rightObject, leftKey, rightKey, state, runs, missing, relation, confidence, margin, reason,
     reasonDetail, movedFrom, movedWhy, coverId, coverLevel, refusedTests, refusedConfidence,
     refusedMargin, refusedWhy, seq, revision, at.
```

**This closes the footer run's I3**, which was the second item on that run's "what I would fix
first" list.

## What the twenty-three repairs did, measured

- **#1838, a `flow` verdict weighs every part it names — HELD, and it is the fix of the run.** The
  answer now spells four verdicts (`"axis=unread, wrap=unread, align=unread, justify=unread"`), the
  hint count went from the footer's 15 and 14 to **67 and 56**, and **eight of this run's page faults
  were found by it** (P2's eight elements, P3's six containers). This is the footer run's I2 closed.
- **#1839, a refusal names who contested it — HELD.** Every `contested` orphan carries `contestedBy`
  with the candidate key, the design node that took it and `"reason": "vote"` or `"carried"`. The
  footer run's I4 is closed. Its I5 (`unjoined` on a node whose candidate its parent holds) did not
  recur in that shape: this run's one `unjoined` has `eccentricity: 0.839`, which is not the "clear
  winner existed" reading that one carried.
- **#1837, a `where` over a column the source cannot carry fails by name — HELD.** Quoted above. The
  footer run's I3 is closed.
- **#1841, a border colour is read on both sides — HELD.** The navbar pill's 1px `#e5e7eb` stroke
  against the page's `inset-ring-1 inset-ring-border` produces an agreement and no departure, and
  the avatars' `border-width` produced a real departure that a real border closed (I4, P4). The
  footer run's I8 — "`border-color` is not read on the page, so the only colour statement a divider
  can make is unfalsifiable from both sides" — does not reproduce.
- **#1842, a score that moves on an unedited page says what was measured — NOT EXERCISED in the
  shape it names.** The score did not move on an unedited page this run; it did not move on an
  _edited_ one either, which is I7.
- **#1840, a matching sibling layout reaches the shortlist — NOT CLEANLY EXERCISED.** I6 is a
  seating fault of a different kind — three exact candidates, a worse assignment taken — and I cannot
  say from here whether the shortlist or the solve is where it is decided.
- **#1831, a departure with nothing to attribute says undecided — HELD.** The four `border-width`
  rows answer `suspect: "undecided"` with `departure: null`. The remaining complaint is what the row
  says, not what it claims (I4).
- **#1830 / addressed — HELD.** The logo's `painted-by` reading answers `address.names: "unit"` with
  the unit key and all thirteen members listed, which is how the mark's cover could be read at all.
- **#1832 / `measured` — HELD.** Two consecutive pinned checks answer byte-identical `measured`,
  `unpaired`, `score` and `departures`. The Testimonials I11 / Bento I7 / Footer I6 family does not
  reproduce, and neither does the one-pixel evidential drift the footer's correction described.
- **#1816, pairs read outward from the design root — HELD.** `invented: 0` on every check of both
  regions at every revision.
- **#1815, the narrow frame measured at its own width — HELD.** 375 is in `measured` on every call,
  including the first against an empty `/hero`.
- **#1819, a query says which frame its rows are of — HELD.** Every `edges` and `stated` answer
  carried `design: {file: "OeGlUQ32uOTCQS1uxqMzTL", node: "2262:8795"}` with
  `unasked: [{node: "2262:8883"}]`.
- **#1826, an orphan omits `reason` rather than claiming a null one — HELD, counted by key
  presence.** Of the 200 `fom-dom` rows returned, `'reason' in row` is **true on all 183 matched and
  all 8 tentative rows and false on all 9 orphans**. One difference from the footer run's note worth
  recording rather than interpreting: `'refusedWhy' in row` is **true on all 200**, null on the
  matched ones, where that run reported it present only on its two orphans.
- **#1800 / #1810, the refusal floor — HELD.** See the negative control and P11.

## What I would fix first

1. **I5.** A `gap` is weighed against the page although the design's own `justify: "between"` makes
   it inert, and the page is named the suspect for drawing what the design draws. The reading already
   holds `justify` on the same node — #1838 is why — so it has what it needs to know better. This is
   the only thing standing between the desktop region and a clean run, and it asks for a change that
   would overflow the row by 93px.
2. **I4.** A real page fault — the design states a 2px border and the page writes none — is reported
   with `states` and `built` both reading `nothing-nameable`, `read: null`, `departure: null` and a
   `why` about the project's token table. Four such rows held a region at `broken` while saying
   nothing a reader could act on. The fact is available on both sides; the row should carry it.
3. **I2**, then **I3.** Two reading gaps in `from: 'stated'` on the two largest elements of this
   section: a radial gradient reported as linear at angle zero, and a two-family headline reported
   as one family with `italic: null`. Both are silent — a page built from the row looks wrong and the
   row never said so — and `from: 'drawn'` and the Figma MCP both hold the answer.
4. **I6.** Three design nodes with exact 1:1 counterparts seated one level down at the mobile frame,
   two of them onto one element, with `<main>` left carrying nothing. It costs no departure here only
   because the statements on the two misplaced nodes happen to hold on the elements they landed on.

## The calls, in order

1. `git fetch` and `git rebase origin/main` onto **fb46696e9f**; the branch was already there.
2. `TURBO_CONCURRENCY=70% pnpm exec turbo run dev --filter=design-playground-example -- --port 3053`;
   `node node_modules/@conciv/cli/dist/bin.js auth link http://localhost:3053/hero --json` from the
   host directory; a Playwright persistent profile at `/tmp/hero-run/profile` holding two pages at
   1440x1000 and 375x900. Authorised first time. **The two tabs came back from `list_tabs` in the
   reverse of the order they were opened, again**, so `innerWidth` was read in each before either was
   trusted — the 375 tab is listed first.
3. `external_design_get` with both URLs against an empty `/hero` → both regions `not-yet` with one
   `setup` hint each, 107 `accounted` rows, `measured [375,1440,703,895]`, `unserved []`,
   `unanswered []`, and the one `unread` entry of I1.
4. `external_design_query from: 'stated'` on each frame → 90 and 75 rows, `unevaluable []`. The page
   was built from these two answers, `from: 'drawn'`, and three Figma MCP calls.
5. `external_design_query from: 'drawn'` → 20 rows: the Logo and five brand marks as files in the
   plugin's image store, the star and the two rules inline as svg, four avatars as expiring download
   links, and `lucide-react`'s `ArrowUpRight` proposed for both arrows at `tier: "kit"`.
6. **Three Figma MCP calls in the whole run**: `create_session`, `get_screenshot` of each frame, and
   `get_design_context` on `2737:8431` — the last to check I3 rather than to assume it, and
   `get_metadata` on `2262:8821` to read the drawn spacing behind I5. Four, counting that one. None
   of them was needed to read what the design states.
7. Build, then `external_design_get({repair: true})` and `external_design_check` on each region,
   five rounds, across revisions 330/331, 332/333, 335, 336, 337/338.
8. The counterfactual of I4: `ring-2` → `border-2`, re-pair, re-check, keep.
9. `from: 'edges'` on both frames for P13, I6 and the `reason`-key check, counted by key presence.
10. The two controls: `external_tanstack_navigate` to `/about-us`, `external_design_get` and
    `from: 'edges'` on `2683:1097`, then the same for `/team`, then back to `/hero`; plus the #1837
    typo check.
11. `page_eval` and `page_screenshot` at both widths, and four direct Playwright pixel samples
    against the design's own 1440px render.
