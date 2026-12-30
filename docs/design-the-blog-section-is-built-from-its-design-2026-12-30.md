# The Blog Section is built from its design

An acceptance run on an unbuilt section, built **through** the design tools rather than around them,
on `feat/the-acceptance-run-after-the-fixes` at `origin/main` = `20a94a7568`.

## The four numbers

| #   | What                                                           | Reading                                                                                                                                   |
| --- | -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Negative control — Team design `2683:1097` against `/about-us` | **0 of 54** accounted on-page (54 `unmatched`), 66 of 66 `fom-dom` edges `orphan`, `unevaluable: []`, `unpaired: 66`, verdict `unsettled` |
| 2   | Positive control — the same design against `/team`             | **54 of 54** on-page, 70 of 70 edges `matched`, `unpaired: 0`, verdict `done` on the first call, no repair                                |
| 3   | `design_check` reports a GOSPA score                           | **Every run.** 15 checks, 15 `quality.score` values (0.5 → 0.9108 desktop, 0.9033 → 0.8853 mobile)                                        |
| 4   | Instrument or page?                                            | **6 instrument, 5 page** (2 page findings still open, both unclosable without writing a px value)                                         |

The CTA run on 2026-12-30 read **9 instrument, 2 page**. This run reads **6 instrument, 5 page**. The
goal — zero instrument findings — is **not reached**. None of the six is a recurrence of a merged
fix, and none is one of the three known in flight.

## The section, and why it is unbuilt

**Blog Section**, page `90:2112`, component set `Blog 1`:

- desktop `3678:1277` (`Device=Desktop, Mode=Light`, 1440 wide, 29 nodes)
- mobile `3678:1276` (`Device=Mobile, Mode=Light`, 375 wide, 27 nodes)

Static: the only assets are three image fills (`image 54`, `image 39`, `image 21`), no video fill and
no autoplay background, so every node can be compared against a page.

Unbuilt two ways, both measured:

- `ls apps/examples/design-playground/src/routes/` answers `__root.tsx about-us.tsx index.tsx
  newsletter.tsx team.tsx` — no blog route;
- `grep -rln -i blog packages/plugins/design-experimental` answers **nothing**. No fixture, no
  journey, no labelled seat. (For contrast, `pricing` answers
  `test/fixtures/figma/pricing.json` and `test/e2e/pricing-journeys.e2e.test.ts`, which is why
  Pricing was not chosen: the instrument has already been tuned against it.)

## The method

Every round went through the plugin. The Figma MCP was read once per frame — `get_metadata` on both
frames, again on both `Badge` instances and once more on a hidden `arrow-left` to prove it is a leaf,
`get_design_context` and `get_variable_defs` on both frames — and the eight answers, **29 178
characters**, were handed to the first `design_get` as `document`. Every later call passed
`recall: true` and no document: **25 calls**, so about **729 000 characters** were not re-typed. The
CTA run re-sent ~17 000 characters eleven times; #1916 removes that cost entirely, measured.

The build loop was: `design_get` for what the page owes → `design_query` `from: 'stated'` for what
each node is drawn with → markup → `design_check` → fix → check again. `design_query`
`from: 'drawn'` answered the three image URLs, `design_components` answered that the project already
has a `Badge` (`import {Badge} from 'src/components/ui/badge.tsx'`) and that
`obtain.shared.destination` is `src/components/ui`.

## Rounds to zero

Desktop frame `3678:1277` (29 nodes), mobile frame `3678:1276` (27 nodes).

| Round | What changed                                                                     | Frame   | Rev  | Verdict     | Departures | Score  | Nodes | Seated | Missed |
| ----- | -------------------------------------------------------------------------------- | ------- | ---- | ----------- | ---------- | ------ | ----- | ------ | ------ |
| 0     | empty route (`<main />`)                                                         | desktop | 1046 | `not-yet`   | 0          | 0.5    | 29    | 0      | 29     |
| 1     | first markup, after `repair: true`                                               | desktop | 1048 | `broken`    | 12         | 0.8889 | 29    | 24     | 5      |
| 1     | "                                                                                | mobile  | 1049 | `broken`    | 14         | 0.9033 | 27    | 23     | 4      |
| 2     | `items-*` / `justify-*` on every flex container                                  | desktop | 1048 | `broken`    | 1          | 0.8889 | 29    | 24     | 5      |
| 2     | "                                                                                | mobile  | 1049 | `broken`    | 2          | 0.9033 | 27    | 23     | 4      |
| 3     | header's two columns share the row (`md:flex-1` on both)                         | desktop | 1048 | `unsettled` | 0          | 0.8889 | 29    | 24     | 5      |
| 3     | "                                                                                | mobile  | 1049 | `broken`    | 2          | 0.9033 | 27    | 23     | 4      |
| 4     | `w-full` wherever the design states `fill` in a column; `md:flex-1` on the cards | desktop | 1048 | `unsettled` | 0          | 0.8889 | 29    | 24     | 5      |
| 4     | "                                                                                | mobile  | 1049 | `broken`    | 2          | 0.9033 | 27    | 23     | 4      |
| 5     | `repair: true`, then check                                                       | desktop | 1050 | `unsettled` | 0          | 0.9108 | 29    | 25     | 4      |
| 5     | "                                                                                | mobile  | 1051 | `broken`    | 2          | 0.8853 | 27    | 22     | 5      |
| final | re-read after the font probe was reverted                                        | desktop | 1054 | `unsettled` | 0          | 0.9108 | 29    | 25     | 4      |
| final | "                                                                                | mobile  | 1055 | `broken`    | 2          | 0.8853 | 27    | 22     | 5      |

Round 0 is the unbuilt page: `accounted` carried **52 rows**, every one `unmatched`, and `unpaired`
carried **56 refs**. **#1917 holds** — the unbuilt page said what it owed instead of answering an
empty list, and the inventory was the whole work list.

12 of the 26 departures the run opened were closed by round 2 and 13 by round 3; the 2 that remain
are the page/design difference in P4 below.

## Findings

### Instrument

**I1 — `design_query` `from: 'stated'` refuses its own answer on a stroked node.** Measured and
deterministic: `limit: 5` answers 5 rows of 29; `limit: 6` and `limit: 40` both fail with

```
design_query built an answer its own output schema refuses, and this call holds no revision at that
point, so nothing it wrote is named here: at results.5.stroke.paints.0.named.refused.nearest,
Unrecognized key: "authored"
```

Row 5 is the `Badge` (`2682:15866`), whose stroke is `#e5e7eb`; the `nearest` the colour ladder
writes under `named.refused` carries an `authored` key the output schema does not allow. The same key
_is_ allowed one level up — row 0's `fills[0].named.authored` is `var(--background)` and passes. This
blocks the documented build path (`SKILL.md`: "`external_design_query` with `from: 'stated'` … answers
the lengths, colours, faces and layout rules to build each of those keys from") for any page of rows
holding a node with a stroke the ladder cannot name. **I worked around it** with
`where: 'key != "2682:15866"'`, which answered the other 28 rows; the badge's own facts came from
`get_design_context` instead. That is a round I did not get from the tool.

**I2 — `from: 'edges'` refuses the documented page shape.** `page: {tab: '<id>', route: '/blog'}` —
the shape `design_check` takes, and the only field `design_query`'s schema has for naming a page —
passes validation and is then refused with `a query of edges reads the rows of one route and the call
named none`. Measured against four shapes: `route: '/blog'` at the top level answers
(`total 152`); `page: {tab, route}` refuses; `page: {route}` fails validation on `page.tab`;
`page: '/blog'` fails validation. Minor, with a one-word workaround, but the refusal's words are
false of the call that was made.

**I3 — identical sibling texts refuse although their parents are seated.** The three
`February 22, 2026` nodes (`2682:18090`, `2682:18096`, `2821:4397`) are all `orphan` with
`refusedWhy: "crowded"`, `refusedTests: ["margin"]`, confidence 0.9995, margin 0.075 / 0.054 / 0.054.
Measured at revision 1050, their parents **are** seated, on three distinct page nodes:

```
2682:18089 matched .../AswnKw/2S55rQ      2682:18095 matched .../AswnKw#1/2S55rQ
2821:4396  matched .../AswnKw#2/2S55rQ
```

and each date's top candidate is its own parent's child, in order
(`.../AswnKw/2S55rQ/rnJ_nQ` 8.570, `#1` 7.168, `#2` 6.984). Yet every one of those ballots reads
`"structure": 0`. The sibling title nodes, whose text differs, separate on `text` and match by
`vote`. So three of 29 nodes are permanently missed on a page that draws exactly what the design
states, and no page edit can close it. The seat is decidable from the parents the solve had already
chosen; the ballot does not use them.

**I4 — the Badge is named by two edges and seated by none.** Same family as I3. For `2682:15866`
the solve wrote `fom-com` `matched` to `src/components/ui/badge.tsx#Badge` (`reason: "name"`,
`term: "Badge"`) and `fom-src` `matched` to `src/components/ui/badge.tsx:35:5` — and then the
`fom-dom` ballot scored the page's rendered badge (`.../4ye_pg/yvRjUw`) **1.620 on geometry alone**,
`text: 0, label: 0, family: 0, extent: 0`, below its own parent row (2.855), and the node ended
`orphan` (`priced-out` at revision 1048, `contested` at 1050). The page element is a
`<span data-slot="badge">Resources</span>` measuring 92×30 where the design states 90×28, inside the
row the design's `Frame 7` is seated on. The component the design node was matched to is the
component that element is rendered by, and the dom ballot gives that no credit.

**I5 — `overclaimed` fires on every node of a responsive pair.** `SKILL.md` says "Pass every
responsive frame in one array"; doing exactly that produced **38 `overclaimed` rows**, and all 38 pair
`3678:1277` with `3678:1276` — the desktop and mobile frames of one section. The reason text
("a page composed of several designs may be described twice over") is about a page built from a navbar
document and a landing-page document, which is not this. Two device frames of one section claiming the
same element is the arrangement the skill asks for, so this list is 38 rows of noise for every
responsive run.

**I6 — the first check after building a page that was empty when it was paired does not repair.**
Measured: at round 1 the page had been written (`page_eval` answered `articles: 3`, `imgs: 3`,
`bodyH: 809`), and `design_check` answered `pairing.read: "stored"`, `revision: "1046"`,
`seated: 0`, `missed: 29`, `verdict: "not-yet"`, `departures: []`. `SKILL.md` says a check "finds
stale, because the page or the design has moved since that pairing was settled, it pairs again itself
rather than refusing". It did not; an explicit `design_get({repair: true})` was needed, and after it
the same check answered 24 seated and 12 departures. The empty-page pairing has no paired nodes, so
the staleness test — "the page's tree and the paint of **its paired nodes**" — has nothing to compare,
and an unbuilt page is exactly the case #1917 made the tools answer. A run that trusted the skill's
sentence would have read `not-yet` on a finished page and concluded the design states nothing.

None of I1–I6 is a recurrence of #1917, #1919, #1916, #1913 or #1909, and none is CTA 3, 6 or 7:
this design has no gradient, blur or opacity; `from: 'stated'` carried fills, strokes and radii where
the design states them; `from: 'drawn'` answered three `url` rows; and the two `growth` departures that
remain read `discriminates: true` against a measured page difference (255 px against 223 px), not a
length predicted from a design parent.

### Page

**P1 — every flex container needed its align and justify written.** 20 of the 26 round-1 departures
were `flow`, each naming the design's `axis/wrap/align/justify` at a node my markup had left to CSS
defaults. CSS `align-items` defaults to `stretch`; Figma's `start` is `items-start`. Closed in round 2.
This is the tool telling me something I had got wrong and would not have seen.

**P2 — the header's two columns must share the row.** `fill` at `2682:15864`,
`{share: "remaining", basis: "content"}`, observed `19% of its parent along the axis it is laid out
on`. With `grow` (basis `auto`) the long paragraph's max-content basis crushed the left column.
Closed in round 3 by giving both `md:flex-1`.

**P3 — `fill` in a column means full width.** The three cards were uneven (measured image boxes
451×514, 339×387, 316×360 against the design's 368×420), which the pixel pass reported as three
`unexplained` regions. `items-start` on a column stops children stretching, so each node the design
states as `fill` needed `w-full`, and the cards needed `md:flex-1` rather than `md:grow`. Closed in
round 4; all three boxes then measured 368×420 exactly.

**P4 — mobile image heights, open.** `growth` at `2683:3207` and `2683:3215`,
`{axis: "height", states: "fixed", builds: "fill", discriminates: true}`. The design draws card 1's
mobile image 343×255 and cards 2 and 3 at 343×223 — and gives card 1 an `image` wrapper frame the
other two do not have. The page states one rule (`aspect-[343/255] md:aspect-[368/420]`), so cards 2
and 3 differ by 32 px at 375. The only closure is writing 223 px onto two of three identical cards,
so **it stays open and the tool is right to hold it**. `suspect` reads `page`; the cause is the
design's own inconsistency, which is the one thing the suspect column gets wrong here.

**P5 — the photographs are cropped differently, open.** Three `unexplained` regions of 368×420,
88 265 / 77 666 / 57 156 differing pixels of 154 560, `says: "unstated"`. The design crops each fill
by hand (`h-[113.35%] left-[-26.63%]`, `h-[119.73%] top-[-6.16%]`, `h-[159.8%] left-[-17.49%]`); the
page uses `object-cover`. Closing it means transcribing three pairs of percentages, so it stays open.

## What the tools told me, and what I had to find another way

Told me, and I would not have found otherwise: that every container needed `items-*`/`justify-*`
(P1); that the header row was giving the left column 19% (P2); that the three cards were uneven, with
the pixel pass naming the boxes (P3); that the project already had a `Badge` and where a shared
component belongs; the three image URLs; and every length, face, token and layout rule in
`from: 'stated'` — `gap-16`, `gap-6`, `gap-5`, `gap-2`, `--text-5xl`, `--text-2xl`,
`--muted-foreground`, `--foreground` were read off the answer, not guessed.

Found another way: the Badge's own facts, because I1 refused the row (`get_design_context` instead);
the `edges` route argument, by trying four shapes against I2; and that the page had in fact been
built at round 1, by `page_eval`, because the check said `seated: 0` (I6).

One probe came back inconclusive and is reported as such: I removed weight 600 from the Google Sans
link in `__root.tsx` to see whether the check would catch a missing face, and the heading measured
278×48 either way (the design states 279×48), with `document.fonts` holding 37 faces at weight 600
regardless — Google serves a variable font, so the declaration changes nothing measurable. The edit
was reverted; `__root.tsx` is untouched in the diff.

## What refuted the brief

- The brief says "the run record's 'Instrument or page?' count reads 0 instrument" is the goal. It
  reads **6**. Three of those (I1, I2, I6) are in doors the brief treats as settled.
- The brief says "if one of these failure modes recurs, that is a regression". None recurred. #1917
  and #1916 are the two that this run exercised hardest and both held.
- `SKILL.md`'s sentence about a check repairing a stale pairing itself is false for the one case the
  skill spends a section on — the page that was empty when it was paired (I6).

## The page

`apps/examples/design-playground/src/routes/blog.tsx`, 56 lines, one `Post` part and the route
component, reusing the project's `Badge`. The three photographs are **not committed** (the repo takes
no images): they are downloaded to `public/blog/` from the `url` rows `from: 'drawn'` answered, the
same arrangement `newsletter.tsx` already uses for its SVGs. A checkout without them renders the
layout with three empty boxes.

## Gates to run

Not run here, per the brief:

- `turbo run typecheck --filter=design-playground-example`
- `pnpm lint` and `pnpm format` over the two changed files
- no test suite is implicated: the route is an example page, and nothing in
  `packages/plugins/design-experimental` changed.

## What I would fix first

I3 and I4 are one defect: a design node whose correct seat is a child of a seat the solve has already
made gets no credit for that parent, so identical siblings refuse on margin and a component-matched
node loses to its own parent. Closing it would have taken this run from 4 missed nodes to 0 or 1 on
each frame. I1 is the cheapest: one key in one output schema.
