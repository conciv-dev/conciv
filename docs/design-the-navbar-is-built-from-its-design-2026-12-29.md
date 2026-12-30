# The navbar is built from its design

Tenth acceptance run of the design-pairing instrument, and the first on the four cover changes that
landed today: #1852 (a document passes as an argument), #1853 (a count says which design the door
gave it), #1854 (a root is not the band it sits in, and a calculated length is named) and #1855 (a
free candidate is seated, and a refusal says what happened). The page is `/navbar` in
`apps/examples/design-playground`, built from Figma `OeGlUQ32uOTCQS1uxqMzTL`, page **Navbar Section**
(`90:2115`), frames `2683:3451` (Device=Desktop, Mode=Light, 1440x80) and `2683:3450` (Device=Mobile,
Mode=Light, 375x76), both passed to `external_design_get` in one array.

One `get_metadata` on the page id found the frames. The page holds exactly one navbar component set,
`2683:3452` "Navbar", with four variants. **Taken:** `2683:3451` and `2683:3450`. **Skipped:**
`2683:3449` (Device=Mobile, Mode=Dark) and `2683:3448` (Device=Desktop, Mode=Dark), out of scope
because the page renders in the light theme; and `2711:1060`, a 3830x74 annotation frame named "."
holding two text layers ("Minimal Agency Navbar" and its description), which is not a navbar.

Measured against `origin/main` at **e320a69822** ("a free candidate is seated, and a refusal says
what happened", #1855). `git rev-parse HEAD` answered
`e320a698229cc50b13c7d5566b384769cb52a02b`, which is `origin/main` after `git fetch origin main`, so
no rebase was needed. Every number below was read off a live call against
`http://localhost:3064/navbar`, in two headless authorised pages at 1440x1000 and 375x900.

**Which door answered.** `served` read `{readerFormat: 2, readerStatus: "current", designSource: "the
Figma MCP the agent holds", age: 0, read: "fresh"}` on **every** `external_design_get`, **every**
`external_design_check` and both `external_design_query` calls with `from: 'stated'` of this run.
Nothing answered `the Figma REST API` except the two controls, which pass `document: null` by design
and therefore read the REST door — their counts and this run's are not comparable, and are not
compared.

## Instrument or page?

**17 findings. 9 are the instrument talking about itself; 8 are about the design or the page.**

|                                                | FAQ (#1812) | Testimonials | Bento   | Footer | Hero    | Login   | this run   |
| ---------------------------------------------- | ----------- | ------------ | ------- | ------ | ------- | ------- | ---------- |
| findings, instrument / page                    | 13 / 8      | 11 / 10      | 8 / 10  | 8 / 11 | 7 / 13  | 8 / 12  | **9 / 8**  |
| page faults the instrument found and I closed  | 0           | 3            | 4       | 2      | 4       | 3       | **1**      |
| departures at the end, desktop + mobile        | 1           | 1            | 73      | 0      | 2 + 0   | 0 + 1   | **1 + 0**  |
| hints at an evidential width, at the end       | 0           | 40 + 40      | 40 + 40 | 0 + 0  | 67 + 56 | 8 + 14  | **12 + 0** |
| `unserved` / `unanswered` on the final `get`   | 24 / 2      | 8 / 2        | 0 / 0   | 0 / 0  | 0 / 0   | 0 / 0   | **0 / 0**  |
| widths or heights written to close a departure | 0           | 0            | 0       | 0      | 0       | 0       | **0**      |
| design nodes seated, desktop / mobile          | —           | —            | —       | —      | 120/110 | 14 / 22 | **17 / 3** |

**The brief chose a navbar because it is dense with instances, and that is exactly what the run
measured.** The desktop frame ends fully seated — 17 of 17, `quality.score` 0.9841515358893317,
`unpaired: []`, `invented: 0`, which is the best seating any of the ten runs has recorded. It got
there through one page change, a `<span>` around each nav label, which moved `seated` from 10 to 17
in a single revision. The mobile frame ends at 3 of 4 with the one node that has a **pixel-exact**
page element refused.

**The run's largest finding is that the desktop frame could not seat at all until the page added a
wrapper element that nothing about the design or the browser requires.** Six nav links, each an
`<a>` whose only child is a text run, carry _the same_ `fom-dom` key as that text run. The design
states a frame and a text at each of those six places. One key cannot hold two design nodes, so six
frames were refused `contested` — and with them, for reasons the solve does not explain, the Logo,
whose own top-scoring candidate was free and uncontested (I1, I2).

**The second is about the cover stage, which is what changed most since the last run.** On the
mobile frame, the design root `2683:3450` (375x76) and the inner frame `2683:3428` (343x40) both
seat on the same page element — the 147x40 logo link — through one cover, while the header and the
inner div they correspond to go unseated and `2683:4525`, the 36x36 menu button whose page element
measures 36x36 at exactly the stated 323,18, is refused `contested` (I5).

**#1855 did not close the Login run's I2.** A free, uncontested, top-scoring candidate was still
refused, and this run can say more about it than the Login run could: the refusal was _joint_. It
lifted when six unrelated design nodes found seats, not when anything about the Logo changed.

## Verdict, GOSPA and intervals at both widths

Final `external_design_check`, one region each, each paired from the tab at that region's own width,
with the full six-answer `document` on every call:

```
2683:3451  Device=Desktop, Mode=Light                   verdict "broken"
  served   {readerFormat: 2, readerStatus: "current",
            designSource: "the Figma MCP the agent holds", age: 0, read: "fresh"}
  pairing  {read: "stored", revision: "383", age: 2051}
  quality  {score: 0.9841515358893317, distance: 0.2694238898813619, nodes: 17,
            seated: 17, kept: 17, localisation: 0.2694238898813619,
            missed: 0, invented: 0, fit: 0.9841515358893318, decided: 0.6266117496894988}
  departures 1   [stroke 2683:3314 -> /S0QHjA/eYC34Q/-ZGVZA/8WTT1g/IdK-cA@About us,
                  align "inside", suspect "page"]
  tentative []   lost 0   unpaired []
  unexpressible [{kind: "gap", design: 2683:3308, reason: "the design states no gap"}]
  unexplained 1  [2821:4537, box {x:144,y:20,w:147,h:40}, 5880 px, 74 differing, "unstated"]
  measured [375, 1440, 703, 895, 1151]   unserved []   transportCut []   unsent []
  pixels.pairs 17

2683:3450  Device=Mobile, Mode=Light                    verdict "unsettled"
  served   {readerFormat: 2, readerStatus: "current",
            designSource: "the Figma MCP the agent holds", age: 0, read: "fresh"}
  pairing  {read: "stored", revision: "382", age: 1207}
  quality  {score: 0.6815105867099656, distance: 1.2739576531601378, nodes: 4,
            seated: 3, kept: 3, localisation: 0.7739576531601378,
            missed: 1, invented: 0, fit: 0.7420141156132875, decided: 0.6867773734825424}
  departures []   tentative []   lost []
  unpaired [{model: "fom", key: "2683:4525"}]
  unexpressible []   unexplained []   readings 0
  measured [375, 1440, 703, 895, 1151]   unserved []   transportCut []   unsent []
  pixels.pairs 1
```

`intervals` on the final `external_design_get` (`limit: 80`, `repair: true`):

```
width 1440  hints 12  {flow: 10, stroke: 1, escape: 1}   unevaluable 0
width  375  hints  0  {}                                 unevaluable 0
width  703  hints  0  {}                                 unevaluable 1
width  895  hints  0  {}                                 unevaluable 1
width 1151  hints  0  {}                                 unevaluable 1
```

Read from the narrow tab the same call answers 18 at 1440 (`{flow: 10, stroke: 1, escape: 1, type:
6}`) and still 0 at 375.

The three `unevaluable` entries each read, verbatim:

```
Device=Mobile, Mode=Light states no reflow rule anywhere, so the design is evidence at the 375px it
was drawn at and states nothing at 703px: an auto-layout squeezed to another width is this reader's
arrangement and not the designer's, and where a design is responsive it says so in a second frame a
re-layout cannot read
```

That is correct and is not a finding: two frames are evidence at two widths, not across two bands.

**`measured` is reproducible.** Two consecutive desktop checks, the second pinned, with nothing
between them:

```
design_check(2683:3451)            rev 373  score 0.7816276306832219  seated 10  measured [375,1440,703,895,1151]
design_check(2683:3451, pin: true) rev 373  score 0.7816276306832219  seated 10  measured [375,1440,703,895,1151]
```

## What was built

`/navbar` renders one `<header>` holding a logo link, a pill-group `<nav>` of six links with the
first marked `aria-current="page"`, a "Let's Collaborate" call to action with an arrow in a white
disc, and a circular menu `<button>`. One file,
`apps/examples/design-playground/src/routes/navbar.tsx`, 52 lines. One asset was downloaded from the
`get_design_context` link into `apps/examples/design-playground/public/navbar/` and is used
unmodified as an `<img>`: `logo.svg`, the 147x40 export of the Logo component, which draws the
`#030712` disc and the knocked-out "shadcnspace." lockup as one file.

Reused rather than rebuilt: `Button` from `@/components/ui/button` for the mobile menu
(`variant="outline"` is the design's `bg-background` + 1px `--border` + `shadow-xs` exactly, and
`size="icon"` is `size-9` = the stated 36, with the base rule
`[&_svg:not([class*='size-'])]:size-4` giving the stated 16px icon with nothing written); and
`ArrowUpRight` and `Menu` from `lucide-react`, which `team.tsx:73` already establishes as the
project's icon source. Both icons are exact matches for the design's exports, verified path by path:
the design's `menu` is `M2.66667 3.33333H13.3333M2.66667 8H13.3333M2.66667 12.6667H13.3333` at
`stroke-width="1.33333"` in a 16 viewBox, which is Lucide's `M4 5h16 M4 12h16 M4 19h16` at its
default weight 2 scaled by 16/24 to the character; the design's `arrow-up-right` is `M11.3333
11.3333V4.66667H4.66667M11.3333 4.66667L4.66667 11.3333` at `stroke-width="1.5"`, which is Lucide's
geometry at a weight of 2.25, written as `strokeWidth={2.25}`. Nothing was added to any shared
package.

**No width and no height is written in any class, bracket or `calc`.** A scan of the file for `w-[`,
`h-[`, `size-[`, `max-w-[`, `min-w-[`, `h-<n>` and `calc(` returns nothing. The numbers in the file
are:

- `width={147} height={40}` on the logo `<img>` — the intrinsic box its own export carries;
- `size-4` on the CTA's arrow. **This is the one place the file states a box.** The design states
  16x16 for it; Lucide's own default is 24 and renders 24 without it (measured: the disc came out
  40x40 and the bar 88 tall before this was added). It follows `team.tsx:73` and the Login record's
  same choice, and it is recorded here rather than hidden. The mobile `Menu` carries no `size-*` at
  all, because `Button` sizes it, and measures the stated 16x16;
- `inset-ring-1` on the active pill — a stroke weight, not a box (P3, I3);
- `strokeWidth={2.25}` on the arrow — a stroke weight.

Every place the design fixes a layout dimension is a relationship instead:

- the bar is `px-4 pt-4 pb-5 xl:px-20 xl:py-5`, which is the design's 16/16/20 at mobile and 80/20
  at desktop, and its height is what its one 40px-tall row plus that padding comes to: **80** at
  desktop and **76** at mobile, both exactly as stated;
- the inner row is `flex flex-1 items-center justify-between xl:px-16` — 1440 − 160 − 128 = **1152**
  of content inside a **1280** box at 80,20, which is the frame the design states to the pixel, and
  343 at 16,16 at mobile, likewise exact;
- the pill group is `gap-0.5 p-0.5` around links of `px-4 py-2`, so its 40 is 2 + (8 + 20 + 8) + 2
  and no part of it is written down;
- the CTA is `gap-3 py-1 pr-1 pl-5` around a disc of `p-2` around a 16px icon, so its 40 is 4 + (8 +
  16 + 8) + 4;
- the two frames the desktop design states and the mobile design does not — the nav group and the
  CTA — are `hidden xl:flex`, and the menu button is `xl:hidden`.

Measured against the frames, after the page fixes below:

|             | design @1440    | page @1440          | design @375   | page @375     |
| ----------- | --------------- | ------------------- | ------------- | ------------- |
| root        | 1440x80 @0,0    | 1440x80 @0,0        | 375x76 @0,0   | 375x76 @0,0   |
| inner row   | 1280x40 @80,20  | 1280x40 @80,20      | 343x40 @16,16 | 343x40 @16,16 |
| logo        | 147x40 @144,20  | 147x40 @144,20      | 147x40 @16,16 | 147x40 @16,16 |
| pill group  | 484x40 @463,20  | 482.3x40 @464,20    | —             | —             |
| active pill | 91x36 @465,22   | 90.5x36 @466,22     | —             | —             |
| "Services"  | 87x36 @558,22   | 87x36 @558.5,22     | —             | —             |
| "Awards"    | 81x36 @864,22   | 80.9x36 @863.4,22   | —             | —             |
| CTA         | 177x40 @1119,20 | 176.7x40 @1119.3,20 | —             | —             |
| CTA disc    | 32x32 @1260,24  | 32x32 @1260,24      | —             | —             |
| menu button | —               | —                   | 36x36 @323,18 | 36x36 @323,18 |
| menu icon   | —               | —                   | 16x16 @333,28 | 16x16 @333,28 |

Every box the design states is matched exactly. The residue is 1.7px across the pill group and
0.1–0.5px per label, which is P6. `scrollWidth` equals `clientWidth` at 375, 1279, 1280 and 1440, so
nothing overflows at any width either side of the breakpoint; the layout flips at exactly 1280,
checked at 1279 (`navVisible: false, btnVisible: true, header 1279x76`) and 1280 (`navVisible: true,
btnVisible: false, header 1280x80`).

## Instrument — 9

### I1. A design node whose top-scoring candidate is free and uncontested is refused `unjoined`, and the refusal is joint: it lifted when six _other_ nodes were seated. Standing — the Login run's I2, now with the cause narrowed. #1855 did not close it.

At revisions 369 and 371 the desktop frame refused `2821:4537`, the 147x40 Logo instance:

```
["2821:4537", null, "orphan", refusedWhy: "unjoined", {"eccentricity": 2.3244}]
```

Its ballots, sorted by score, highest first:

```
["/S0QHjA/eYC34Q/-ZGVZA/et_xlA/t8tz2g", 3.080312313820387, chosen: false,
  {structure: 0, seed: 0, geometry: 2.327114621872069, text: 0, label: 0, family: 0,
   mark: 0, extent: 0.7531976919483182, color: 0}]
["/S0QHjA/eYC34Q/-ZGVZA/et_xlA",        3.0414854388836408, chosen: false, …]
```

3.0803 is the highest `fom-dom` ballot score anywhere in that frame. **What would show this is not
an instrument defect, and what each check answered:**

- _the candidate is contested._ `external_design_query({from: 'edges', design: <desktop>, where:
  'kind == "fom-dom" && rightKey == "/S0QHjA/eYC34Q/-ZGVZA/et_xlA/t8tz2g"'})` answered **`total: 0`**
  — no design node of that frame took it. `from: 'ballots'` filtered to that candidate answered
  `total: 2`, both rows `2821:4537`, both `chosen: false`. Free and uncontested, measured, not
  assumed.
- _the candidate was culled before the solve saw it._ `from: 'culled'` for `2821:4537` answers
  `{kept: 8, considered: 17, dropped: 9}` with a `cutoff` of 0.09703486693259514 and a rank-9 first
  row of `/S0QHjA/eYC34Q/-ZGVZA`. The `<img>` is rank 1 and kept.
- _the refusal is `unbuilt`, meaning the page renders nothing the node states._ It is `unjoined`,
  not `unbuilt`.
- _the node is not an accounting unit, so nothing is owed for it._ That is true of `accounted` and is
  itself I9; it does not explain a refusal, because the node is counted in `quality.nodes`, listed in
  `unpaired`, and `from: 'stated'` names it as one of the frame's 17.

**What the counterfactual then showed.** Wrapping each nav label in a `<span>` — a change that
touches nothing about the Logo, the `<img>`, or any ancestor of either — moved the frame from
`seated: 10, missed: 7` to `seated: 17, missed: 0`, and `2821:4537` seated on the very candidate it
had been refused:

```
["2821:4537", "/S0QHjA/eYC34Q/-ZGVZA/et_xlA/t8tz2g", "matched"]
```

So the refusal was never about this node's own evidence. The assignment refused a set, and the
reason given for one member of that set — `unjoined` — names nothing a reader can act on at that
node. Not worked around at the node; closed only by I2's workaround elsewhere.

### I2. An element whose only child is a text run carries the same `fom-dom` key as that text run, so a design frame-plus-text pair cannot both seat. NEW, and the change the page had to make.

`from: 'observations'` at width 1440, filtered to the nav subtree, answers two objects under one key
for each link:

```
{object: "3bQD3A", key: "/S0QHjA/eYC34Q/-ZGVZA/8WTT1g/IdK-cA@About us", text: "About us"}
{object: "44XCSw", key: "/S0QHjA/eYC34Q/-ZGVZA/8WTT1g/IdK-cA@About us", text: null}
```

The `<a>` and its text run share `/…/IdK-cA@About us` exactly; the bare `/…/IdK-cA` appears in no
observation, so the `<a>` has no key of its own. The design states a frame (`2683:3314`, 91x36, with
the fill, the stroke and the shadow) and a text (`2683:3315`, 59x20) at that place. The text took the
key and all six frames were refused:

```
["2683:3314", null, "orphan", refusedWhy: "contested",
  {contestedBy: [{candidateKey: "/S0QHjA/eYC34Q/-ZGVZA/8WTT1g/IdK-cA@About us",
                  leftKey: "2683:3315", reason: "vote"}], eccentricity: 2.2695}]
```

**The refusal itself is correct**, and that is worth saying: `2683:3314`'s ballots are
`@About us` at 2.2271 (taken by `2683:3315`) and the nav group at 1.5349 (taken by `2683:3313`), and
both winners are better fits. `contested` is the right word for the right reason. The defect is one
level up, in the key: there are two page elements there and the model offers one address.

**What would show this is not an instrument defect:** that the page genuinely renders one element
where the design states two. It does not — the `<a>` is a box with its own fill, inset ring and
shadow, and the text is a separate text run inside it, which is precisely the design's structure.
**Worked around**, by adding `<span>{label}</span>`, which gives the `<a>` the key
`/…/IdK-cA@About us` and the span `/…/IdK-cA@About us/5Vj2xQ`. The span does nothing for the browser,
nothing for a screen reader and nothing for the design; it exists so the model has two addresses.
That workaround is in the shipped page, and it is the only thing in it that is there for the
instrument.

### I3. The `stroke` channel fires its first departure in seven runs, and it fires at the only CSS that honours the design's own `align: "inside"`. NEW, and the finding of the run.

The design states the active pill's stroke as inside-aligned, 1px, bound to `border`:

```
{kind: "stroke", target: {model: "dom", key: "/S0QHjA/eYC34Q/-ZGVZA/8WTT1g/IdK-cA@About us"},
 design: {model: "fom", key: "2683:3314"}, align: "inside",
 weight: {binds: {rung: "variable", name: "border"}},
 color: {token: "--border", as: "var(--border)", binds: {rung: "variable", name: "border"}},
 sides: [], suspect: "page"}
```

The page draws `inset-ring-1 inset-ring-border`, whose computed `box-shadow` is `oklch(0.922 0 0) 0px
0px 0px 1px inset` — a 1px stroke, in the `--border` token, placed inside the box, which is what
`align: "inside"` means and what a CSS `border` cannot do. The reading:

```
answer {answered: "scored", verdict: "violated", observed: "0px"}
weighs {weighed: "pixels", pairs: 1, pixels: 2114, differing: 54}
says   {stands: "confident", verdict: "violated", observed: "0px"}
place  src/routes/navbar.tsx:28:13
```

`observed: "0px"`. The reader reads `border-width` and nothing else, so the construct that satisfies
the statement reads as the absence of the statement.

**The counterfactual, run rather than assumed.** Reverting that one class to `border` and re-pairing:

|                               | `inset-ring-1` (shipped) | `border`                         |
| ----------------------------- | ------------------------ | -------------------------------- |
| verdict                       | **`broken`**             | **`done`**                       |
| departures                    | 1 (`stroke`)             | 0                                |
| `quality.score`               | 0.9841515358893317       | 0.9837874707679101               |
| bar height (design 80)        | **80**                   | 82                               |
| pill group height (design 40) | **40**                   | 42                               |
| active pill (design 91x36)    | **90.5x36**              | 92.5x38                          |
| `unexplained` regions         | **1**                    | 4                                |
| differing pixels in them      | **74**                   | 839 + 349 + 304 + 169 = **1661** |

The page that misses every stated box by 2px and differs in 1661 pixels answers `done`. The page
that matches every stated box and differs in 74 answers `broken`. **The shipped page is the faithful
one**; the departure is left open rather than closed by making the page worse, which is the same rule
as "never write a width to close a departure" read the other way round. Not worked around; there is
no third construct that places a 1px stroke inside a CSS box.

### I4. The mobile region seats three nodes at 375, two of them paired auto-layout nodes and one a paired image node, and writes zero `intervals[].hints` there. NEW.

Final `get`, every call of this run:

```
width  375  hints 0  {}  unevaluable 0
width 1440  hints 12 {flow: 10, stroke: 1, escape: 1}  unevaluable 0
```

`SKILL.md` states that three kinds are written with no comparison to the page at all: "a `flow` for
every paired auto-layout node, a `media` for every paired image node, and one `escape` proposing
`--space` per region". The mobile frame's `2683:3450` and `2683:3428` are both auto-layout (the
design context writes `flex`, `items-center` and `justify-center`/`justify-between` on them) and both
are `matched`; `2821:4511` is an image node and is `matched` `equivalent`. At least two `flow` and
one `media` are owed at 375. Zero arrive.

**What would show this is not an instrument defect:** that 375 is not an evidential width, or that
the nodes are not paired, or that total agreement explains the silence. All three fail. `unevaluable`
is `[]` at 375 while it is populated at 703, 895 and 1151, so 375 is governed. `from: 'edges'` shows
the three matched. And agreement cannot explain it, because those three kinds are written _without_
comparing to the page — the desktop region in the same answer writes one `flow` for each of its
paired auto-layout nodes. Not worked around.

### I5. On the mobile frame a cover seats both the design root and the inner frame on the 147x40 logo link, and the one node with a pixel-exact page element is refused. NEW, and about the stage that changed most.

Final mobile edges, revision 382:

```
["2683:4525", null,                                "orphan",  refusedWhy: "contested"]
["2821:4511", "/S0QHjA/eYC34Q/-ZGVZA/et_xlA/t8tz2g", "matched", "equivalent"]
["2683:3450", "/S0QHjA/eYC34Q/-ZGVZA/et_xlA",        "matched", "contains",
              coverId: "dom:/S0QHjA/eYC34Q/-ZGVZA/et_xlA", coverLevel: 1]
["2683:3428", "/S0QHjA/eYC34Q/-ZGVZA/et_xlA",        "matched", "part-of",
              coverId: "dom:/S0QHjA/eYC34Q/-ZGVZA/et_xlA", coverLevel: 0]
```

`2683:3450` is the 375x76 bar and `2683:3428` the 343x40 row inside it. `/…/et_xlA` is the 147x40
logo link. The page's `<header>` (375x76) and inner `<div>` (343x40) are both present, both measured,
and neither is seated. At the earlier revision 372 the cover ran the other way, holding four members
— the header at level 0 and the inner div, the button and the menu `<svg>` at level 1 — and the
`unexplained` list then named both displacements outright:

```
{design: 2683:3428, target: /S0QHjA/eYC34Q/-ZGVZA/et_xlA, box: {x:16,y:16,w:147,h:40},
 pixels: 5880, differing: 74, expectedByChance: 1.0544986411312817e-15, says: "unstated"}
{design: 2683:3450, target: /S0QHjA/eYC34Q/-ZGVZA/U9Vf8Q/n33OpQ, box: {x:333,y:28,w:16,h:16},
 pixels: 256, differing: 20, expectedByChance: 9.195751277592131e-16, says: "unstated"}
```

A 343-wide design node declared `equivalent` to a 147-wide element, and a 375x76 root reaching a
16x16 icon.

**Why the menu button loses.** Ballots on `/S0QHjA/eYC34Q/-ZGVZA/U9Vf8Q`, the `<button>`:

```
["2683:3450", 1.2288280509953098, chosen: false]
["2683:4525", 1.156645390200978,  chosen: false]
["2683:3428", 0.915691931918103,  chosen: false]
["2821:4511", 0.17203254153490857, chosen: false]
```

`2683:4525`'s own terms on it are `{structure: 0, seed: 0, geometry: 1.0020362719735592, text: 0,
label: 0, family: 0.15460911822741885, mark: 0, extent: 0, color: 0}` — a geometry term of 1.002,
which is what an element measuring 36x36 at exactly the stated 323,18 earns. The root, a node 29
times its area, outscores it by 0.0722 and takes it by carry, not by vote:

```
contestedBy: [{candidateKey: "/S0QHjA/eYC34Q/-ZGVZA/U9Vf8Q", leftKey: "2683:3450", reason: "carried"}]
```

**What would show this is not an instrument defect:** that the page does not render the button where
the design states it. It renders it at 36x36 @323,18 against a stated 36x36 @323,18 — exact in all
four numbers, the only node in either frame that is. Not worked around; no page change reaches a
cover that starts at the root.

### I6. `quality.nodes`, `seated` and `missed` count `fom-dom` edge rows, not design nodes, so a design node held by a cover of N page elements counts N times. NEW.

`external_design_query({from: 'stated', document})` is the ground truth, and it answers
`unevaluable: []` on both frames:

```
desktop  total 17  keys [2683:3451, 2683:3308, 2821:4537, 2683:3313, 2683:3314, 2683:3315,
                         2683:3316, 2683:3317, 2683:3318, 2683:3319, 2683:3320, 2683:3321,
                         2683:3322, 2683:3323, 2683:3324, 2683:3325, 2683:3326]
mobile   total  4  keys [2683:3450, 2683:3428, 2821:4511, 2683:4525]
```

The mobile frame has **4** design nodes. `quality.nodes` for it answered **7** at revision 372 and
**4** at revision 382. The edge table explains both exactly: at 372 the cover of `2683:3450` had four
members, so the frame held 7 `fom-dom` rows; at 382 it has one, so the frame holds 4. Desktop: 17
stated nodes, 17 rows, `nodes: 17`.

**What would show this is not an instrument defect:** that the design changed between the two
revisions. It did not — same file, same two frames, same door on every call, and `from: 'stated'`
answers 4 both before and after. The consequence is that `seated: 6, missed: 1, nodes: 7` on a
four-node frame is not a count of anything a reader can name, and `seated` is not comparable across
revisions of one frame, let alone across runs. Not worked around; read `from: 'edges'` instead.

### I7. `quality.score` is bit-identical across a page edit that closed a real departure. Standing — the Hero run's I7, the Login run's I8, fourth run. By design; recorded, not filed.

Revision 369 (before the `justify-between` fix, one `flow` departure, verdict `broken`) and revision
373 (after it, zero departures, verdict `unsettled`) answer:

```
rev 369  score 0.7816276306832219  distance 3.712330278385228  seated 10  missed 7
rev 373  score 0.7816276306832219  distance 3.712330278385228  seated 10  missed 7
```

The brief names this as known and by design — GOSPA reads the evidence a pairing carries for its
seats, not what those seats draw — and `SKILL.md` says so in as many words. No fix attempted.

### I8. A region can be `honoured` and still differ in 839 of 3052 pixels, with no departure and no instruction. NEW.

At revision 373 the desktop region answered `unsettled` with zero departures and three `unexplained`
regions:

```
[2683:3313, /S0QHjA/eYC34Q/-ZGVZA/8WTT1g,         {x:462,y:20,w:486,h:42}, 3052 px, 839 differing, "honoured"]
[2683:3315, /…/8WTT1g/IdK-cA@About us,            {x:464,y:22,w:94,h:38},  2374 px, 304 differing, "unstated"]
[2683:3326, /S0QHjA/eYC34Q/-ZGVZA/IYGA9Q,         {x:1119,y:21,w:177,h:40},5118 px, 169 differing, "honoured"]
```

1312 differing pixels, all of them the 2px that P3 later closed, and the two largest carry `says:
"honoured"` — the vocabulary statement at that node was honoured and the pixels differ anyway. The
verdict over the region is `unsettled`, which `SKILL.md` defines as "no departures and the pairing
still has open questions"; nothing in the answer points at the 2px. Closed by the page (P3), not by
the instrument.

### I9. `accounted` holds 16 rows for a frame `from: 'stated'` says has 17 nodes, and the missing row is the node that was refused. NEW, small.

Desktop `accounted` lists 16 keys, all `on-page` at the end. `from: 'stated'` lists 17.
`quality.nodes` is 17. The one key in `stated` and not in `accounted` is `2821:4537`, the Logo
instance — the same node I1 is about. **What would show this is not a defect:** that a component
instance is deliberately not an accounting unit. That is plausible and may well be the intent; what
is not reconcilable is that the same node is then counted in `nodes`, listed in `unpaired` and
seated in `edges`, so three of the four answers treat it as a node the page owes and one does not.
Not worked around.

## Page or design — 8

### P1. The design root states `justify: "between"` and the page stated `start`. Page fault, found by the instrument, closed.

The only departure the instrument found that was genuinely the page's:

```
{kind: "flow", target: {model: "dom", key: "/S0QHjA/eYC34Q"},
 design: {model: "fom", key: "2683:3451"},
 axis: "row", wrap: "none", align: "center", justify: "between", suspect: "page"}
reading: {answered: "scored", verdict: "violated", observed: "axis=row, wrap=none, align=center, justify=start"}
```

The `<header>` had `flex items-center` and no `justify-between`. It has one child, so nothing moved
when it was added — which is exactly the kind of statement a human eye does not catch and the
instrument does. Closed at revision 373: zero departures, `justify=between` `honoured`.

### P2. The CTA's arrow rendered at Lucide's own 24px default where the design states 16. Page fault, found by hand, closed.

Before `size-4`: the arrow measured 24x24, the white disc 40x40 against a stated 32x32, the CTA 48
tall against a stated 40, and the whole bar 88 against a stated 80. The instrument did not report it
— at that revision the CTA node was seated and no `media` or box hint named it. Found by measuring
the page against the frame by hand. Closed with `size-4`, the stated 16 and the project's own
convention; the mobile `Menu` needs nothing because `Button` sizes it.

### P3. Figma's inside stroke and the CSS border box differ by one pixel a side — and this run closes it, without writing a width. Standing from the Login run's P4, now closed on the page.

The Login record left this open across the whole page: "Figma draws a 1px stroke inside the box, CSS
`border` with `border-box` draws it inside the padding box and adds it to the border box", +2 on
every bordered element and on every ancestor that hugs it. `inset-ring-1 inset-ring-border` draws
the same 1px in the same token inside the same box and adds nothing, because it is a box-shadow. The
measured effect is in I3's table: bar 82 → **80**, pill group 42 → **40**, pill 38 → **36**, all
three now exactly what the design states, with no number written anywhere. **The cost is I3**, and
the two findings are one decision seen from the two sides.

### P4. The design's mobile menu button states a padding that cannot produce its own box. Design finding, named by reading the design.

`2683:4525` states `px-[var(--padding/12px,12px)] py-[var(--padding/0px,0px)]` and `size-[36px]`
around a 16x16 icon. 12 + 16 + 12 = 40, not 36; 0 + 16 + 0 = 16, not 36. The fixed size wins in
Figma and the padding is decoration. The page does not reproduce the contradiction: `Button
size="icon"` is a 36x36 control whose icon centres in it, which measures 36x36 @323,18 against the
stated 36x36 @323,18. Worth taking to the design: the padding variables on that node state nothing
true.

### P5. Three tokens the project has are near but not equal to what the design states, and none was invented. Project finding, open.

| design states                  | project token          | project value      |
| ------------------------------ | ---------------------- | ------------------ |
| `muted` `#f3f4f6`              | `--muted`              | `oklch(0.97 0 0)`  |
| `border` `#e5e7eb`             | `--border`             | `oklch(0.922 0 0)` |
| `primary-foreground` `#f9fafb` | `--primary-foreground` | `oklch(0.985 0 0)` |

All three are neutral greys where the design's are very slightly blue. The matches that are exact:
`background` `#ffffff` = `--background`, `foreground` `#030712` = `--foreground`
(`oklch(0.1296 0.0274 261.69)`), `primary` `#030712` = `--primary`, `muted-foreground` `#4b5563` =
`--muted-foreground` (`oklch(0.4461 0.0263 256.8)`). The colour token set is closed; no token was
added, renamed or invented, and no hex or `color-mix()` was written. This is the Login record's P10
on three more tokens.

### P6. The six labels are 0.1–0.5px narrower than Figma draws them, which is 1.7px across the pill group. Page finding, open and not closable.

Design 91 / 87 / 67 / 67 / 77 / 81 and page 90.5 / 87 / 67.4 / 67 / 77.4 / 80.9, so the group is
482.3 against a stated 484 and sits at 464 rather than 463 under `justify-between`. The design's
`get_design_context` names the face `Google_Sans:Medium` and the page loads Google Sans 500 from
Google Fonts; the residue is the webfont's metrics against Figma's. The one hint the instrument wrote
about type says the same thing from its own side, on all six labels:

```
typeface: {states: {family: "Google Sans", style: "Medium"},
           asks: {renders: "family", family: "Google Sans"},
           draws: {drew: "unread", why: "this document declares a face for Google Sans that it has
             not finished loading, so which face drew here is not settled and no face is named as
             absent: a width measured now would read a face that is on its way as one that is not
             there"}}
```

Nothing to fix; writing a width to close it is exactly what the brief forbids.

### P7. The logo differs in 74 of 5880 pixels, and the check says `unstated`. Page finding, open.

```
[2821:4537, /S0QHjA/eYC34Q/-ZGVZA/et_xlA/t8tz2g, {x:144,y:20,w:147,h:40}, 5880, 74, "unstated"]
```

The file is the design's own export, downloaded from the `get_design_context` link, used unmodified
at its intrinsic 147x40 and placed at exactly the stated 144,20. 74 pixels on the edges of a
knocked-out wordmark is the browser's rasteriser against Figma's. Recorded, not chased.

### P8. The design gives two widths, the content needs a third, and nothing the instrument reads can weigh the breakpoint. Open by construction.

The desktop row needs 147 + 484 + 177 = 808 of content, plus the inner row's 128 and the bar's 160 =
**1096**, so the first Tailwind step that fits is `xl` (1280); `lg` (1024) overflows by 72px, which
was measured before it was chosen. Between 376 and 1279 the page shows the mobile layout and between
1280 and 1439 the desktop one. Neither frame is evidence anywhere in that band — every interval the
sampler put there answers `unevaluable` with the reason quoted above — so the instrument never weighs
the choice, in either direction. The two frames state two points; the page has to state a curve, and
the curve is unmeasured. This is not a defect in anything; it is the shape of the evidence, and it is
worth stating because a reader could otherwise take "zero departures between the frames" for
agreement.

## The two controls, on this commit

Both were run against **e320a69822**, with the Team design
`https://www.figma.com/design/OeGlUQ32uOTCQS1uxqMzTL/Shadcn-Space?node-id=2683-1097`, by navigating
the same 1440px tab with `external_tanstack_navigate`, calling
`external_design_get({design, page: null, region: null, document: null, limit: 200})` and counting
with `external_design_query({from: 'edges', route, design, where: 'kind == "fom-dom"', limit: 200})`.
Both read **the Figma REST API**, because `document` is null for them by design.

**Negative control — Team design against `/about-us`: 0 of 54 accounted, 0 seated. No regression.**

```
route      /about-us
designSource  the Figma REST API
edges      total 66   states {orphan: 66}   unevaluable []
accounted  54         states {unmatched: 54}
unpaired   66
regions    [{region: {model: "fom", key: "2683:1097"}, verdict: "unsettled"}]
intervals  width 1440 -> 1 hint; 19 further widths -> 0 hints each
unsent     []
```

Every one of the 66 `fom-dom` edges is `orphan` and `unevaluable` is empty, so the count establishes
itself. **Nothing above zero. The maintainer's verified zero holds.**

**Positive control — the same design against `/team`: 54 of 54 on-page, 70 of 70 edges matched.**

```
route      /team
designSource  the Figma REST API
edges      total 70   states {matched: 70}   unevaluable []
accounted  54         states {on-page: 54}
unpaired   0
regions    [{region: {model: "fom", key: "2683:1097"}, verdict: "done"}]
intervals  width 1440 -> 44 hints; 12 further widths -> 0 hints each
unsent     []
```

`verdict: "done"` on the first call, no repair and no second `get`. Both denominators reproduce the
Footer, Hero and Login runs exactly — 66 edge rows on `/about-us` and 70 on `/team` for one 54-node
design, and 44 hints at 1440 on `/team`.

**And #1837 was exercised directly.** A `where` over a column `edges` does not carry fails by name:

```
external_design_query({from: 'edges', route: '/team', …, where: 'fomKey == "2683:1097"'})
  -> unknown column "fomKey" in where for edges. Available columns are kind, leftObject,
     rightObject, leftKey, rightKey, state, runs, missing, relation, confidence, margin, reason,
     reasonDetail, movedFrom, movedWhy, coverId, coverLevel, refusedTests, refusedConfidence,
     refusedMargin, refusedWhy, seq, revision, at.
```

It fired a second time unprompted, on `ballots`, which carries a different column set and said so:

```
external_design_query({from: 'ballots', …, where: 'leftObject == "2683:4525"'})
  -> unknown column "leftObject" in where for ballots. Available columns are kind, leftKey,
     candidateKey, score, terms, chosen, seq, revision, at.
```

## What the four cover changes did, measured

- **#1852, a document passes as an argument — HELD, and the Login run's I1 is void on this path.**
  The six MCP answers were written into the `execute_typescript` program as string literals and
  passed as `document`. Their lengths, read back inside the sandbox on the first call, were
  `[1560, 7147, 725, 356, 2098, 348]` — the 7147-character design context arrived whole, and
  `served.designSource` read `the Figma MCP the agent holds` on that call and on every call after it.
  No chunking, no file staging and no `external_page_eval` anywhere on the document path.
  **A caution for the next run:** sandbox globals do **not** persist between `execute_typescript`
  calls (`globalThis.__navbarDoc` set in one call read back `undefined` in the next), so the document
  is re-sent per call, and one counterfactual of this run was accidentally made with an abbreviated
  document. That run's intervals showed `{flow, stroke, escape}` and no `type` hints; re-run verbatim,
  the same call answered 18 hints including 6 `type`. **An abridged document silently changes what
  the design states.** Every number in this record's verdict, GOSPA, intervals and control sections
  is from a verbatim-document call.
- **#1853, a count says which design the door gave it — HELD.** Every `quality` block carried
  `comparison: "The design source is the Figma MCP the agent holds. Do not compare these counts or
  the score across design sources…"`, and every `edges` and `stated` answer carried
  `design: {file: "OeGlUQ32uOTCQS1uxqMzTL", node: …}` with `unasked` naming the other frame. The
  warning is what let this record keep the controls' REST numbers separate from the run's MCP ones.
- **#1854, a root is not the band it sits in — HELD on desktop, NOT on mobile.** The desktop root
  `2683:3451` seats on `/S0QHjA/eYC34Q`, the `<header>`, `equivalent`, at every revision of the run,
  and the Login run's I5 (the root taking the band's seat and the band then being blamed) did not
  recur. On mobile the root is on the logo link through a cover instead (I5 above), which is a
  different failure in the same place.
- **#1855, a free candidate is seated, and a refusal says what happened — NOT HELD.** The refusal
  does say what happened: `refusedWhy` is populated on every orphan of this run, `contestedBy` names
  the candidate, the design node that took it and whether by `vote` or by `carried`, and that is a
  real improvement a reader can act on — six of the seven desktop orphans were explained well enough
  to find the cause in one query. But the free candidate was not seated: `2821:4537`'s top candidate
  was free, uncontested and the highest-scoring ballot in the frame, and it was refused `unjoined`
  (I1), which is the one `refusedWhy` of this run that names nothing actionable.
- **#1832 / `measured` — HELD.** Two consecutive checks, the second pinned, answer byte-identical
  `score`, `seated`, `measured`, `revision` and `departures`.
- **#1816, pairs read outward from the design root — HELD.** `invented: 0` on every check of both
  regions at every revision of the run.
- **#1815, the narrow frame measured at its own width — HELD.** 375 is in `measured` on every call,
  including the first against an empty `/navbar`.
- **The `declared` pass is honest about what it cannot claim.** Six `unclaimed` entries, each
  `failed: "place-shared"`, naming `src/routes/navbar.tsx:28:13` and saying "the source place that
  renders this element renders more than one element on this page, the way a list or a map does, so
  one opening would have to carry one id for every row of it". Correct, and a different limitation
  from I2 — that one is about the key, this one about the stamp.
- **The three `unread` entries are honest statements about the MCP, not defects.** `{facts: [opacity,
  reflow, constraints, ink], how: "uncarried"}`; `{facts: [tokens], how: "uncarried"}`; and
  `{facts: [sizing], how: "unspoken"}`, which names the 14 nodes it affects and says "it wrote one
  for 3 of the 17 nodes of this design and none for the other 14". None carries an `instead`, which
  is correct: no further call closes them.
- **`lost` is the stabiliser tracking a move, and the documented sentence covers it.** At revision
  377, each of the six text nodes carries both a `matched` edge to its new span key and a `lost` edge
  to its old key, `relation: "equivalent"`, `runs: 0`, `missing: 2`. The Login run's I4 filed this
  shape; `SKILL.md` says `lost` holds "previous pairs the stabiliser still tracks, even if a
  replacement exists", so it is behaving as written. By revision 383 `lost` is 0. Not filed.
- **The known proved-negative was not met.** No departure of this run carried pixel evidence reading
  `undistinguished` or `nothing`; the one departure at the end was weighed on pixels
  (`{weighed: "pixels", pairs: 1, pixels: 2114, differing: 54}`).
- **No injected off-screen iframe appeared.** `scrollWidth` equals `clientWidth` at all four widths
  checked and the measured DOM holds 60 distinct keys, all of them the page's own.

## What I would fix first

1. **I2.** An element whose only child is a text run has no `fom-dom` key of its own, so a design
   frame-plus-text pair can never both seat on it. This is the single reason a correctly built page
   sat at 10 of 17, and the only reason the shipped page carries a `<span>` that does nothing. It is
   not a navbar problem — a button with a label, a badge, a table cell, a list item and a link are
   all this shape, and every design system states them as a frame around a text.
2. **I3.** The `stroke` reader reads `border-width` and answers `observed: "0px"` for an inset ring.
   The design's own word for what it wants is `align: "inside"`, and the inset ring is the only CSS
   that does it. As it stands the check rewards the construct that misses every stated box by 2px and
   differs in 22 times as many pixels. Reading `box-shadow` with the `inset` keyword, at a spread
   that matches the stated weight, would close it.
3. **I5 and I1 together.** A cover that starts at the design root reaches four levels down and takes
   an element that is a sibling node's near-exact match — 1.2288 for a 375x76 node against 1.1566 for
   a 36x36 node on a 36x36 element — and the node that loses is then `contested` with nothing it can
   do. On the desktop side the same solve refused a free, uncontested, top-scoring candidate and only
   released it when six unrelated nodes were seated. Both say the assignment's decisions are not
   separable per node while the answer explains them per node.
4. **I6.** `quality.nodes`, `seated` and `missed` count edge rows. A four-node frame reporting
   `nodes: 7, seated: 6` is not wrong by a little; it is counting a different thing than its name
   says, and it is the number every one of these records has put in its headline table.

## The calls, in order

1. `git fetch origin main`; `git rev-parse HEAD` answered
   **e320a698229cc50b13c7d5566b384769cb52a02b**, which is `origin/main`, so no rebase was needed.
2. `TURBO_CONCURRENCY=70% pnpm exec turbo run dev --filter=design-playground-example -- --port 3064`;
   `node node_modules/@conciv/cli/dist/bin.js auth link http://localhost:3064/navbar --json` from the
   host directory; a Playwright persistent profile at `/tmp/navbar-run/profile` holding two pages at
   1440x1000 and 375x900. Authorised first time. **The two tabs came back from `list_tabs` in the
   reverse of the order they were opened, again**, so `innerWidth` was read in each before either was
   trusted.
3. **Seven Figma MCP calls**: `create_session`, `get_metadata` on the page `90:2115` to find the
   frames, then `get_metadata`, `get_design_context` and `get_variable_defs` for each of the two
   frames. Two screenshots came back with the design contexts and were used as the visual target.
4. One asset downloaded with `curl -L` into `public/navbar/`; the two icon exports fetched to `/tmp`,
   compared path-for-path against Lucide's geometry, and deleted.
5. `external_design_get` with both URLs and the six answers as `document`, against an empty
   `/navbar` → `accounted: 16` all `unchecked`, `unpaired: 0`, `served.designSource` the MCP, three
   `unread` entries.
6. Build; `external_design_get({repair: true})` and `external_design_check` per region, from the tab
   at that region's own width, across revisions 368–383.
7. `from: 'edges'`, `from: 'ballots'`, `from: 'culled'`, `from: 'observations'`, `from: 'runs'` and
   `from: 'stated'` for I1–I6 and I9, counted by key presence and with `unevaluable` checked empty on
   every one.
8. Four counterfactuals, each run rather than assumed: `justify-between` on the root (P1, kept);
   `size-4` on the arrow (P2, kept); `<span>` around each label (I2, kept — 10 → 17 seats); and
   `border` against `inset-ring-1` (I3/P3, the ring kept).
9. The two controls: `external_tanstack_navigate` to `/about-us`, `external_design_get` and
   `from: 'edges'` on `2683:1097`, then the same for `/team`, then back to `/navbar`; plus the #1837
   typo check on `edges` and the unprompted one on `ballots`.
10. `page_screenshot` at both widths, and a headless Playwright pass at 1440, 1280, 1279 and 375 that
    confirmed the red outline in the 375px `page_screenshot` image is the plugin's pairing overlay on
    the mis-seated logo link (I5) and not the page: `getComputedStyle(header img).outline` reads
    `oklab(0.708 0 0 / 0.5) none 3px` — `none` — at every one of the four widths.
