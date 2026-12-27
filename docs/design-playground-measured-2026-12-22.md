# The playground, measured against the frames it was built from

Date: 2026-12-22. Base: `feat/design-experimental-skeleton` at `74aa83ece4`, measured on
`test/the-playground-is-measured`. Nothing in product code was changed; this lane only ran the tool and recorded
what it said.

## The two fractions

**Of 6 predicted departures, 2 are named correctly, 1 is named at the wrong node, and 3 are missed.**

**Of 115 findings reported across the four route/width pairs, 85 stand as stated, 3 more name a real departure at
the wrong node, and 27 are false.**

The two numbers point the same way. The tool is precise about the one departure family it can see (colour) and
exact about the one it reads from text (casing). It is silent about three departures that are plainly visible in
the rendered DOM, and a quarter of what it does report is an artefact of its own pairing rather than anything
wrong with the page.

## How the runs were made

- `apps/examples/design-playground`, `pnpm dev`, port 3003. Dev-server pid 33697; four successive headless
  Chromium runs drove the pages (pids 40097, 44436, 52175, 59634, each stopped by its captured pid).
- A browser context carries the engine's trust, so one context cannot hold both widths: the 1440 pair and the 375
  pair were run in separate browser sessions, each logged in with `conciv auth link`.
- `design_get` then `design_check` for all four route/width pairs, pointing at file `OeGlUQ32uOTCQS1uxqMzTL` and
  the node the README's route map names.

| route         | variant        | node         | width | violated | `complete` |
| ------------- | -------------- | ------------ | ----- | -------- | ---------- |
| `/pricing-02` | Desktop, Light | `2547:18355` | 1440  | 32       | `false`    |
| `/pricing-02` | Mobile, Light  | `2547:18354` | 375   | 29       | `false`    |
| `/pricing-01` | Desktop, Light | `2547:18348` | 1440  | 23       | `true`     |
| `/pricing-01` | Mobile, Light  | `2547:18347` | 375   | 31       | `true`     |

Every call answered `verdict: "broken"`.

### Where the store and the cache are

- Store: `~/Library/Application Support/conciv/state/plugin-storage/00640065.../store/mapping.db` (4.3 MB), with
  tables `designs, objects, targets, edges, ballots, runs, observations, readings, openings, assets, images,
  settings`. The plugin id is hex-encoded UTF-16 in that path.
- Rendered pictures: `.../store/images/`, 30 files, 2.5 MB. `design_query from=assets sweep=plan` answered
  `{held: 2537316, kept: 30, stopped: "under the ceiling", took: []}`.
- The host app's own `apps/examples/design-playground/.conciv/conciv.db` holds the engine's tables and **no design
  tables at all** — the design store is global per plugin, not per project.

## Score against the written prediction

| #   | predicted departure                                                    | verdict                                | what the tool said                                                                                                                                                                                |
| --- | ---------------------------------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Typeface** — kit sets Google Sans, app renders the `font-sans` stack | **MISSED**                             | No hint of any font/typeface kind exists. A regex for `font\|typeface\|Google Sans` over every hint of all four runs matches nothing. The page reports `-apple-system` on every element measured. |
| 2   | **Colour** — shadcn neutrals vs the kit's gray ramp                    | **FOUND, named** (2 of 4 tokens)       | 84 of the 85 real findings. Quoted below. `--foreground` and `--muted-foreground` named exactly; `--border` and `--primary` never named.                                                          |
| 3   | **Radius** — kit states 12px, `rounded-xl` resolves to 14px            | **MISSED**                             | No radius hint of any kind; a regex for `radius\|corner` over every hint of all four runs matches nothing. The page reports `border-radius: 14px` on every card at both widths.                   |
| 4   | **Casing drift** — four Pricing 01 feature strings                     | **FOUND, named exactly**               | All four, at 375 only. Quoted below.                                                                                                                                                              |
| 5   | **Fixed columns on mobile** — 240px features, 248px copy               | **MISSED**                             | No size/width/dimension hint kind. At 375 the page reports both columns at `w=279` and content height; the tool says nothing about either.                                                        |
| 6   | **Badge and card geometry**                                            | **PART FOUND, PART AT THE WRONG NODE** | The card gap at mobile is named exactly. The badge geometry is reported on the badge's wrapper, not the badge. Card padding and card radius never mentioned.                                      |

### Prediction 2 — found, and a developer can act on it

One full `departures` entry, verbatim:

```
design:   {model: fom, key: 2756:9453}
interval: {from: 1440, to: 1440, fromEdge: range, toEdge: range}   width: 1440
hint:     kind: escape, property: color, px: 0
          departure: {renders: "oklch(0.145 0 0)", suspect: "design"}
          why: "the design states #030712 for color and the page renders oklch(0.145 0 0), which the
                project names --foreground; the project names no color token within 1 delta E of
                #030712, so the design states a colour this project cannot express while the page
                states one it can, and the design is the side more likely wrong: leave color on
                --foreground until the design is checked"
says:     answered: scored, verdict: violated, observed: "oklch(0.145 0 0)"
place:    placed: source, src/routes/pricing-02.tsx:107:11, component: h1
pixels:   saw: differences, box {x: 536, y: 110, w: 368, h: 96}, expectedByChance: 0
ballots:  design_query from=ballots route=/pricing-02 revision=8 where='leftKey == "2756:9453"'
```

The distinct colour pairs it reported, across all four runs:

```
color:            #030712 -> oklch(0.145 0 0)   (--foreground)         suspect=design
color:            #4b5563 -> oklch(0.556 0 0)   (--muted-foreground)   suspect=design
background-color: #030712 -> oklch(0.145 0 0)   (--foreground)         suspect=design
```

Two caveats on an otherwise clean find:

- It names **2 of the 4 token mismatches the README predicts**. `--border` (#e5e7eb vs oklch(0.922 0 0)) and
  `--primary` (#030712 vs oklch(0.205 0 0)) are never named. The only findings shaped like the border one are the
  separator `paint` findings, and those state the design value as `var(--color-white)`, which is not the kit's
  border colour — they are counted false below.
- Every one carries `suspect: "design"` and the advice _"leave color on --foreground until the design is
  checked"_. That is the opposite instruction to the one the prediction implies. The departure is named
  correctly; the side it blames is a judgement the tool makes on its own, and on this file it is wrong — the kit's
  greys are Tailwind's gray ramp, deliberately, and it is the app's token file that was copied unchanged from
  `shadcn-start`.

### Prediction 4 — found, named exactly, and only at the width where it is true

At 375 on `/pricing-01`, four `text` hints, each naming what the design says and what the page renders:

```
2547:17696  says "SEO optimization"     renders "SEO Optimization"     src/routes/pricing-01.tsx:75 <span>
2547:17699  says "Monthly analytics"    renders "Monthly Analytics"    src/routes/pricing-01.tsx:75 <span>
2547:17702  says "2x Calls Per Month"   renders "2x Calls per Month"   src/routes/pricing-01.tsx:75 <span>
2547:17705  says "License free assets"  renders "License free Assets"  src/routes/pricing-01.tsx:75 <span>
```

Exactly the four strings the README predicts, and they appear at 375 and at no other width. This is the lane's
cleanest result: the responsive machinery put a mobile-only departure where it belongs. Two small blemishes: the
`difference` field reads `different-words` where the difference is casing, and all four share the source line
`:75` (the `map` callback) — the feature they belong to is recoverable only from the DOM key, which carries
`@SEO Optimization` and so on.

### Prediction 6 — the card gap is named, the badge is reported on the wrong node

Named exactly, at 375 on `/pricing-02`:

```
kind: gap, design 2364:378, axis column
amount: calc(var(--spacing) * 8)   observed: 24px
place:  src/routes/pricing-02.tsx:61
```

32px stated, 24px rendered — `gap-6 lg:gap-8` is 24px below `lg`. A developer can act on that line directly.

The badge half is not actionable. At both widths the tool reports a `pad` violation on the kit's badge node
(`2682:18698`, `2577:3688`, `2577:3682`) placed at `src/routes/pricing-02.tsx:64` — which is the wrapper
`<div className="flex items-start gap-4">`, with `observed: "0px"`. The badge itself, one line down, measures
`pad=4px 12px`, `size=14px`: it already matches the kit. The departure the README records is that the match was
made by `className` over the stock component rather than by the component — a provenance departure. The tool
points at a neighbouring element and states an amount that is false of the badge, so it is counted as the right
departure at the wrong node, not as a true finding.

Card padding (`32px`, matching the kit's p-32) and card radius (`14px`, not matching the kit's 12px) are never
mentioned at all.

## The false findings

27 of 115. Three mechanisms, each systematic rather than noisy.

### 1. Flow axis inverted on container elements — 12 findings

At both widths on both routes the tool reports a container's axis as the opposite of what the design states:

```
flow 2682:18697  states row, observed column   src/routes/pricing-02.tsx:103  <header>
flow 2259:14370  states row, observed column   src/routes/pricing-02.tsx:101  <section>
flow 2547:18030  states row, observed column   src/routes/pricing-02.tsx:84   <ul>
flow 2682:18580  states row, observed column   src/routes/pricing-01.tsx:89   <header>
flow 2277:14560  states row, observed column   src/routes/pricing-01.tsx:87   <section>
flow 2547:17620  states row, observed column   src/routes/pricing-01.tsx:45   <div>  (component: Badge)
```

The page observations are right: the header does stack a badge above a title, the section is a column, the
feature list is a column. The frames are columns there too. The design side is wrong because the design node
paired to each of these is a different node — several carry `component: Badge`, and `2682:18697` is the node the
same run's `design_get` paired to a DOM key _inside a card_. These are pairing failures reported as page defects.
`pixels.saw` is `nothing` for almost all of them, so the pixel pass neither corroborates nor contradicts.

### 2. Separator and dark-circle paints stated as white — 9 findings

```
paint 2547:18051  states var(--color-white), observed oklch(0.922 0 0)  src/components/ui/separator.tsx:12
paint 2540:7864   states var(--color-white), observed oklch(0.145 0 0)  src/routes/pricing-01.tsx:61  <span>
```

The second group sits on `pricing-01.tsx:61`, which is `bg-foreground` — a deliberately dark circle behind an
arrow icon. A design node stating solid white has been paired to it; `2682:18660`'s own `unevaluable` reason
names it _"Badge states no sizing…"_. The separator group claims the kit wants a white separator where the page
renders the border grey; the README records the kit's border as `#e5e7eb`, so white is not what that frame
states. Both groups are wrong-node pairings.

### 3. Alpha ignored on tinted backgrounds — 4 findings

```
background-color: #3b82f6 -> oklab(0.623 -0.0378 -0.2106 / 0.1)  (--color-blue-500)
background-color: #2dd4bf -> oklab(0.777 -0.1519 -0.0051 / 0.2)  (--color-teal-400)
```

These are `bg-blue-500/10` and `bg-teal-400/20` on the Pricing 01 plan cards. The page uses exactly the token the
tool names, at a transparency; the tool compares against the token's opaque base and concludes the project "names
no color token within 1 delta E". The tint is visibly correct on the page. Two per desktop run and two per mobile
run.

### 4. Two remaining pads — 2 findings

`pad 2682:18697` at `pricing-02.tsx:103` (`observed: "0px 64px"`, from `lg:px-16`) rides on the same mis-paired
header node as mechanism 1. `pad 2359:90` at `pricing-01.tsx:88` (`observed: "32px 16px"`, from `px-4 py-8`)
corresponds to nothing on the list and to nothing visibly wrong.

### Per-run split

| run                 | violated | real   | right departure, wrong node | false  |
| ------------------- | -------- | ------ | --------------------------- | ------ |
| `/pricing-02` @1440 | 32       | 23     | 2                           | 7      |
| `/pricing-02` @375  | 29       | 23     | 1                           | 5      |
| `/pricing-01` @1440 | 23       | 16     | 0                           | 7      |
| `/pricing-01` @375  | 31       | 23     | 0                           | 8      |
| **total**           | **115**  | **85** | **3**                       | **27** |

## The two widths compared

This is the first time the responsive machinery can be judged against frames at both widths, and it splits into
one clear success and two clear failures.

**What only appears at 375, correctly.** The four casing findings on `/pricing-01`, and the 32px→24px card gap on
`/pricing-02`. Both are genuinely mobile-only departures, and both appear at 375 and nowhere else. The machinery
put them where they belong.

**What only appears at 1440.** The `pad` on `<header>` (`0px 64px`, from `lg:px-16`) and the `flow` on
`pricing-02.tsx:113` — the only finding in the whole set where the page observes `row` and the design states
`column`, which is the cards container at the one width where it really is a row. Both ride on mis-paired nodes.

**What appears at both.** Every colour finding, and every one of the three false mechanisms above. A departure
that does not move with the breakpoint is reported identically at both widths, which is right.

**Failure 1: the two routes do not agree on whether the width axis exists.** `/pricing-01` bisects it into 14
intervals and finds the `lg` breakpoint from both sides — `506..1023 toEdge: declared` and
`1024..1369 fromEdge: declared`. `/pricing-02` returns a single interval, `1440..1440` with
`fromEdge: range, toEdge: range` at desktop and `375..375 range/range` at mobile, as though the page had no
breakpoint at all. It is not for want of probing: `design_query from=runs` reports `widthProbes: 64` for
`/pricing-02` against `widthProbes: 50` for `/pricing-01`. The same app, the same `lg` breakpoint, more probes,
no intervals. `/pricing-02` is also the route that never reaches `complete: true`; `/pricing-01` reaches it at
both widths.

**Failure 2: one node governs one interval and the two variants are never joined.** Away from the width the
browser is actually at, every interval reports 75 or 76 `unevaluable` entries and one hint, with reasons of the
right shape:

```
2359:86     "banner states no sizing, so it keeps the 375x1356 it was drawn with"
2682:18653  "Frame 7 states no sizing, so it keeps the 343x28 it was drawn with"
```

That is honest — a thin design is not mistaken for a design that states nothing, and `unexpressible` stays empty
rather than inventing a default. But it means each run judges one variant at one width and the desktop and mobile
nodes of a single component set are never read against each other. The one departure that is _about_ the
relationship between the two variants — prediction 4, which exists only because the kit's own mobile variant
disagrees with its own desktop variant — was caught only because the mobile frame's literal strings differ from
the page, not because anything compared the two frames.

**Side effect worth naming.** `/pricing-01`'s boundary search bisected eleven micro-intervals between 1370 and
1445 (`1370..1371`, `1372..1382`, `1383..1383`, `1384..1392`, `1393..1395`, `1396..1409`, `1410..1410`,
`1411..1411`, `1412..1420`, `1421..1444`, `1445..1920`). Undeclared transitions a pixel or two wide in that band
are text reflow — which is prediction 1's consequence, the feature rows wrapping because the typeface is wrong.
The tool measured the symptom to the pixel and reported it as a list of width boundaries, never as a typeface
departure.

## The pixel pass is comparing pictures at different scales

Every `pixels` field in this report rests on a comparison that should not be trusted. From
`design_query from=assets` and the `images` table:

| region       | page picture | design picture | frame the README states | implied scale |
| ------------ | ------------ | -------------- | ----------------------- | ------------- |
| `2547:18348` | 1440x900     | 1024x476       | 1440x668                | 0.711         |
| `2547:18355` | 1440x949     | 1024x658       | 1440x924                | 0.711         |

The design side is rendered to a 1024px ceiling and the page side at 1:1, and `pixels.compared.region` is then
the intersection — `{x:0, y:0, w:1024, h:476}` — with `outside: {page: 808576, design: 0}`, which is exactly
`1440*900 − 1024*476`. At 375 the compared regions are `284x1024` and `188x1024` against a 375-wide page. So the
pass compares a shrunken design against the top-left corner of a full-size page, and `saw: "differences"` on any
node carries no information about whether that node departs. This is a tool defect, not a page departure, and it
is why the false findings above could not be adjudicated by their pixel evidence.

## The questions the brief asked while we were there

**Does a finding name a component from the playground with a line, or a DOM node?** Both, and reliably. On
`/pricing-02` at 1440 all 65 `places` resolved to source. Findings named
`src/components/ui/separator.tsx:12 <SeparatorPrimitive.Root>` as well as `src/routes/pricing-02.tsx:107:11 <h1>`
and `src/routes/pricing-01.tsx:75 <span>`, each with a `column` and the props the call site passes. Where a
finding was not violated, `place` reads `unsought` rather than a fake location — 60 of 107 entries on that run.
`component` additionally names the imported component (`Badge`) when the DOM node carries the stamp, and is
`null` rather than guessing when it does not. This part of the tool does what it says.

**Does `served` report which door answered and the age of the design?** Yes, on every call, from both `design_get`
and `design_check`: `{door: "the Figma desktop server", read: "fresh", age: 0}`. Worth one note — across eight
calls, including repeated calls on the same region of an unchanged page in the same session, `read` was `fresh`
and `age` was `0` every single time. The read-back path the tool's own description promises ("a later call on an
unchanged page reads it back instead of matching again") never reported a hit in these runs. `unread` was `null`
throughout, so nothing was bounded, refused or unreadable.

**Does one joined `departures` entry answer "why does this exist and where do I fix it"?** For a real finding,
yes. The entry quoted under prediction 2 names the design node, the interval and width it was read at, the hint
with its reasoning in the domain's voice, the verdict and what was observed, the file, line and column to edit,
the pixel box, and a ready-to-run `design_query` for the ballots behind the pair. Nothing is collapsed and the
signals stay distinguishable. The join is the strongest part of the output.

The weakness is not the shape of the entry but what reaches it. A false finding is joined just as richly as a
true one: the inverted `flow` on `<header>` arrives with a confident source line, a design node, and a `pixels`
field, and nothing in the entry marks it as resting on a pair the assignment may have got wrong. `edges` carries
`confidence`, `margin` and `refusedTests` for exactly this purpose and the departure does not surface any of
them — a reader has to go to `design_query from=edges` to learn how much to trust the pair the finding stands on.
Threading the pair's confidence into the departure is the single change that would most improve the 85-of-115
ratio, because it would let a reader sort the 27 out without re-deriving them by hand.

## What this lane could not prove

- The six predictions were scored against the README's list and against what the rendered DOM reports. For a
  handful of individual findings — the 64px header padding, the 16px/32px outer padding on `/pricing-01` mobile —
  judging true from false needs the frame's own value for that node, which this lane read only through the tool
  being measured. Both are counted false on the ground that they correspond to nothing on the list and to nothing
  visibly wrong, and both are flagged here rather than buried.
- The test suite was not run; the orchestrator runs it.

## This judgement is a fixture now

Everything above was read and judged by a person once. It is transcribed, finding by finding, into
`packages/plugins/design-experimental/test/fixtures/graded/playground-2026-12-22.json`, and
`pnpm --filter @conciv/plugin-design-experimental run grade` scores the tool's own answer against it.

The grade asks what an agent asks: `design_get` with the Figma link, the page and no region, then
`design_check` on the region the frame governs, for each of the four pairs, with every input parsed by
`GetInputSchema`/`CheckInputSchema` and every answer read back through `GetOutputSchema`/`CheckOutputSchema`.
It reads the `departures` the tool answers with and nothing behind it, so a required input, a refused call or
a changed answer fails the grade instead of being read around. The pairs settle from the recordings in
`test/fixtures/playground/`, so nothing live is reached: the design side is the Figma desktop server's own
answers, replayed, and the page side is the reading each run recorded, served to the tool for the tab that
names it.

Nothing in the grade judges anything: it matches a finding to the label this document gave it, and says how
many findings no label covers, because a grade cannot label a finding nobody has seen.

The transcription keeps one ambiguity this document left rather than resolving it. The three colour pairs listed
under prediction 2 include `background-color: #030712 -> oklch(0.145 0 0)`, and false mechanism 2 counts the dark
circle paints at `pricing-01.tsx:61` — the same findings. The per-run totals leave one of them per `/pricing-01`
run inside the real count without naming which, so the fixture labels that group `ambiguous`, carries the count
this document gives it, and the grade reports it apart from the three settled labels.

Run it at another knob to see what the numbers rest on: with `nearness` set to `intersection-over-union` the
grade reads 114 findings rather than 115, the badge pads at the wrong node fall from 3 to 1, three labelled
findings are gone, and two findings appear that nobody has judged.

What the grade still does not cross: the engine's tool registry and its rpc transport. It builds the two
tools the way `src/plugin.ts` builds them and calls `execute` itself, because reaching them through a started
engine needs a design door and a page reading the engine can serve, and the plugin has an option for a
recorded page (`pageFromStore`) and none for a recorded design — the recorded doors live in the test
utilities. The smallest honest path to the registry is a plugin option naming a recorded design door, or a
`design_get` `document` input that accepts what the desktop server answers rather than only the REST shape;
until one of those exists, `test/it/plugin.it.test.ts` is what proves the registry hop, and this grade proves
everything from the tools' schemas inward.
