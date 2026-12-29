# The FAQ section is built from its design

Fourth acceptance run of the design-pairing instrument, and the first since the repairs of #1785,
#1786, #1787, #1789, #1796, #1797, #1798 and #1800. The page is `/faq` in
`apps/examples/design-playground`, built from Figma `OeGlUQ32uOTCQS1uxqMzTL`, frames `2683:2700`
(Device=Desktop, Mode=Light) and `2683:2698` (Device=Mobile, Mode=Light), both passed to
`external_design_get` in one array.

Every number below was read off a live call against `http://localhost:3004/faq`, measured in a
1440×1000 headless page and in a second authorised page at 375×900.

## Headline

**21 findings. 13 are the instrument talking about itself; 8 are about the design or the page.**

The three earlier runs sat at roughly 9 of 15. This run is 13 of 21 — the same ratio, with a
different cause. The named repairs held: no `growth` departure fired, no `reach` departure fired
(the previous run had ten), the component catalogue answered the whole project from a route it had
never been asked about, and `design_get` shipped no unscored `hints` at the top level. What replaced
those false findings is not true findings. It is silence.

`external_design_check` on the finished page answers `unsettled` for the desktop region with 10
confident pairs, **zero** `departures`, **zero** `readings`, **zero** `honoured`, **zero**
`intervals[].hints` at the one width where the design is evidence, **zero** `pixels.pairs`, an empty
`unexplained` and an empty `unsent` — and no field anywhere in the answer that says what is
unsettled. The page it is reading matches the design to within 2px at both frame widths, measured by
hand.

So the honest summary of the repairs: they removed the findings that were wrong. They did not
produce findings that are right, and most of them could not be exercised at all, because nothing
was weighed. "No `growth` departure fired" is weak evidence when no departure of any kind fired.

## What was built

`/faq` renders the section as six `<details name="faq">` rows inside one column. `name` gives the
exclusive accordion the design shows (one row open) with no JavaScript, and `<summary>` gives the
keyboard and screen-reader behaviour for free. The row is a two-column grid
(`grid-cols-[1fr_auto]`); the summary spans both and re-uses them through `grid-cols-subgrid`, so
the question and the icon sit in the same two columns as the answer. The answer is confined to the
first column above `md` and spans both below it, which is exactly the difference the two frames
state: on desktop the icon sits beside the whole text column, on mobile it sits beside the question
alone and the answer runs the full width.

No width or height is written anywhere in the file. The one place the design states a dimension that
nothing else can express — the desktop heading's 488px measure — is left open deliberately; see
finding P4.

Interaction was verified live, not assumed: clicking row 1 opened it and closed row 4 in the same
gesture (`[false,false,false,true,false,false]` → `[true,false,false,false,false,false]`), and
`checkVisibility()` is `false` on every closed row's answer and `true` on the open one.

Measured against the frames:

|               | design   | page @1440 | design  | page @375 |
| ------------- | -------- | ---------- | ------- | --------- |
| closed row    | 1152×78  | 1152×80    | 343×108 | 343×110   |
| open row      | 1152×162 | 1152×164   | 343×346 | 343×348   |
| open question | 1056×30  | 1054×30    | 247×90  | 245×90    |
| open answer   | 1054×72  | 1054×72    | 295×192 | 293×192   |
| badge         | 58×28    | 60×30      | 58×28   | 60×30     |
| heading       | 488×96   | 528×36     | 343×72  | 343×72    |

Every 2px is the same 2px: Figma draws a 1px stroke inside the box, CSS `border` with `border-box`
draws it inside the padding box and adds it to the border box. It is not a fault and the check did
not report it.

## Instrument or page?

### Instrument — 13

**I1. `check` answers `unsettled` and names nothing.** Final call, desktop region:

```
{"verdict":"unsettled","pairing":{"read":"stored","revision":"230"},
 "departures":[],"readings":[],"honoured":[],"unexplained":[],"unsent":[],
 "pixels":{"pairs":[]},"unpaired":27}
```

`SKILL.md` says `unsettled` means "something unrendered, or a pair still tentative". `runs` for that
revision says `pairsTentative: 0`. Nothing in the answer says which node is unrendered. Could not
work around: there is no field to act on.

**I2. Zero hints at the only evidential width.** The same call's `intervals`, filtered to the
interval with no `unevaluable`:

```
[{"w":1440,"span":[1406,1446],"hints":0}]
```

`SKILL.md` states `intervals[].hints` holds "one entry per property of every design node the pairing
paired … plus a `flow` for every paired auto-layout node and a `media` for every paired image node,
plus one `unit` declaration per region." Ten pairs, several of them auto-layout frames, produced
zero hints and not even the one `unit` declaration the region is promised. With no hints there are
no deltas, with no deltas no readings, with no readings no verdict to act on. This is the single
fault the whole run rests on. Not worked around.

**I3. The mobile frame is never measured at its own width.** Every call, from the first to the last:

```
"unserved":[{"width":360,"instead":1440,"reason":"the page changed structure more often than this
interval had its share of the probes to pin, and the call kept the rest for the intervals after it,
so this one is unestablished"}]
```

`measured` never drops below 641 in any of the eight runs — the full list begins
`[641,643,650,665,687,734,770,…]`. The mobile frame governs 375–1439 and nothing was read below 641.
Attempted workaround: a second authorised page at a real 375px viewport, calling from that tab. It
changed `instead` from `1440` to `375` and nothing else — the same 30 stored widths came back, with
360 still unserved. The whole point of passing two frames is evidence at the narrow size, and it
never arrived.

**I4. `runs` has no row for the mobile frame, and none for a repair.** `from: 'runs'` answers one row
per revision and every one of them carries `designNode: "2683:2700"`. The mobile region 2683:2698
never gets a run. Revisions 221 and 228, both created by a `repaired` check of the mobile region,
appear in `pairing.revision` but write no run row, so no `from` of `design_query` accounts for what
they did.

**I5. The staleness test is blind to style.** After an edit that moved the open row's answer from
245px to 293px at 375 and changed the open row's height by 72px, `design_check` answered
`pairing.read: "stored", revision: "222"` — the pairing made before the edit. So did
`design_get`, so did `design_get({reread: true})` (which did re-read the design: `served.age: 0`,
`read: "fresh"`), and so did a check after `page_reload`. The pairing only re-made itself when the
DOM tree changed, and then said `moved: "keys"`. Workaround: perturb the tree (I removed a
redundant wrapper, which was a real simplification anyway). There is no documented argument that
forces a re-pair; `pin: true` only refuses harder.

**I6. A `repaired` answer tells you to do the thing it just did.** `pairing.why`, verbatim:

> "… so this call paired this region again and read everything in this answer back through the
> pairing it made … the pairing the store holds names page nodes this page no longer has, so it was
> not read back and this call carries no reading taken through it; call design_get to pair the page
> as it stands now"

I called `design_get`. It made no new revision (still 227) and answered `hints: []`. The instruction
at the end of the repair is not actionable.

**I7. `page: {tab, route}` is recorded but not honoured.** Calling

```ts
external_design_get({design: ['…node-id=2683-2700'], page: {tab: '<the /faq tab>', route: '/team'}, …})
```

stored a pairing under route `/team` without navigating the tab, which stayed on `/faq`
(`page_route` → `{"pathname":"/faq"}`). The `/team` edge rows then name the FAQ page's own keys —
`/S0QHjA/wqzHtQ/OXVOMQ/3A2InQ/7loh_w#3/JndbdA` is the open row's answer paragraph on `/faq`. Ten
matches were filed against a route that was never rendered. Nothing in the answer says the route it
names is not the route it measured. Worked around by navigating the tab for real with
`tanstack_navigate` first.

**I8. The repaired refusal floor is much better, and is not zero.** With the tab genuinely on
`/team`, the FAQ desktop design against the team page:

```
runs: [{"revision":"233","pairs":{"matched":4,"tentative":0,"orphaned":33}}]
```

4 of 37, not 0 of 54. The four are the header block and its heading text, each at
`relation: "equivalent"`:

```
{"design":"2785:3292","page":"…/F8KnQw/hVvqKA/j8jwtQ","confidence":0.9931,"margin":0.6129}
```

`2785:3292` is "Got questions? We've got answers ready"; the node it paired to on `/team` reads
"Meet the creative minds behind our success". Two different sentences pair at 0.993 confidence
because the surrounding shape is the same shadcn header. This is an enormous improvement on 41 of 54
and it is not the clean floor the repair claims.

**I9. An orphan edge carries no reason.** Every `fom-dom` orphan row at revision 227:

```
{"kind":"fom-dom","left":"2682:15347","right":null,"missing":0,"reason":null,
 "reasonDetail":null,"refusedTests":null,"conf":null}
```

The columns that would say why exist and are all null. The `fom-src` rows for the same nodes do
carry `refusedTests: ["confidence","margin"]`, so the information exists one table over. Worked
around by reading `from: 'ballots'` and `from: 'culled'` by hand, which is where the real answer
turned out to be (see P4).

**I10. A key repeats inside one capped list.** `design_get` with `limit: 6`:

```
"unpaired":[{"key":"2682:15382"},{"key":"2682:15388"},{"key":"2682:15388"},
            {"key":"2682:15388"},{"key":"2682:19035"},{"key":"2682:19034"}]
```

Three of six entries are the same design node, so the capped page of `unpaired` shows four distinct
nodes where it claims six. Worked around by querying `from: 'edges'` instead.

**I11. Two frames do not produce one banded answer.** The desktop region reports all 28 non-1440
intervals `unevaluable` against _itself_:

> "Device=Desktop, Mode=Light states no reflow rule anywhere, so the design is evidence at the
> 1440px it was drawn at and states nothing at 641"

It does not defer to the mobile frame, which governs 375–1439 and was passed in the same array. The
mobile region's own answer mirrors it, declaring 1440 unevaluable. So each of the two frames answers
the whole width range on its own, each with exactly one evidential interval, and the band between
them is covered by neither. The previous run reported `unevaluable` at eleven bands; this one
reports it at 28 and at 29 respectively.

**I12. `document.fonts.check()` answers true for an unloaded face.** On the live page:

```
{"checkGoogleSans":true,
 "loaded":["Google Sans 400 unloaded", … ,"Google Sans 400 loaded","Google Sans 500 unloaded", …]}
```

#1785's repair made the probe answer instead of reading `unread`, but what it answers is
availability, not rendering. I checked whether it mattered here: after
`document.fonts.load('500 20px "Google Sans"')` and `fonts.ready`, every measured height was
unchanged (answer 48→48, question 30→30), so on this page the face was genuinely rendering. On a
page where it is not, this probe would report a typeface agreement that the pixels contradict.

**I13. Variables are unreadable with the token in use, and the documented fix costs six Figma calls.**
`unread`, verbatim and in full on every call:

> "this read carried no variables table to spell them with, because it answered the design at
> OeGlUQ32uOTCQS1uxqMzTL/2683:2700: Figma answered 403: Invalid scope(s): … This endpoint requires
> the file_variables:read scope could not be reached, so all 31 of the variables the 27 binding
> nodes of this design state are unnamed here and the design is read as binding nothing at all"

`instead` names `get_metadata`, `get_design_context` and `get_variable_defs` per frame — six Figma
MCP calls for two frames — to recover what one REST scope would carry. Worked around by not needing
them: `design_query from: 'stated'` reads fills, strokes, type and layout fine, and its
nearest-token prose ("the nearest it names being `--border` at 2.1 delta E, so there are two steps
that close it") was enough to choose every token on the page. The variables cost nothing here
because this design binds tokens the project already names; on a design that binds its own it would
cost everything.

### Page or design — 8

**P1. Badge text weight (page fault, found by the instrument).** The one true departure of the run,
from the first check of a built page:

```
{"kind":"type","design":{"key":"I2682:19035;2547:739"},"weight":"400", …}
```

The design states Google Sans Regular 400; shadcn's `badgeVariants` carries `font-medium`. Closed
with `font-normal` on the Badge's `className`. This is the instrument doing its job, precisely, on
a thing I would not have noticed.

**P2. `::details-content` is the grid item, not the `<p>` (page fault, found by hand).** I first put
`col-span-2 md:col-span-1` on the answer paragraph. `getComputedStyle` reported
`gridColumn: "span 2 / span 2"` and the box stayed 245px wide at 375, because Chromium slots a
`<details>`'s non-summary children into the `::details-content` pseudo, which is the real grid item.
Closed by moving the span to `[&::details-content]:col-span-2 md:[&::details-content]:col-span-1`;
the answer then measured 293×192 against the design's 295×192. The check reported nothing about this
before or after.

**P3. The design's own copy disagrees between its two frames (design fault).** Row 6 reads "How do I
get started with Awake Agency?" on desktop (`2682:15371`) and "How do I get started with Shadcn
Space?" on mobile (`3380:8890`). Row 3 says "Awake Agency" in both. One page cannot render both; it
uses the desktop string. Not closable on the page.

**P4. The desktop heading's measure, left open on purpose — and it is expensive.** The design fixes
`2785:3292` at 488px wide and 96px tall, which wraps it to two lines; the page renders it on one
line at 528px. The only closure is writing a width, so under this run's rules it is not closed.

What it costs is measurable, so I measured it rather than guessing. Temporarily adding `w-[488px]`
(and a `display: contents` wrapper to trip the tree-keyed staleness test of I5), then reverting both:

|                         | pairsMatched | orphaned | deltasReported |
| ----------------------- | ------------ | -------- | -------------- |
| heading free (shipped)  | 10           | 27       | 0              |
| heading pinned to 488px | 14           | 25       | 0              |

The mechanism is in the ballots. For design node `2682:15347`, the first closed row, the solve
considered 53 candidates and chose none; the highest-scoring was
`/S0QHjA/wqzHtQ/OXVOMQ/3A2InQ/7loh_w#1` — the _second_ `<details>`, at score 2.78 against the
correct row's 1.71, with `terms: {"structure":0,"text":0,"label":0,"mark":0,"geometry":1.86}`. Six
visually identical rows are separable only by geometry, and the one-line heading shifts the whole
list up 58px, so every design row's nearest page row is the one below it. That is a page-side cause
with a real cost: four pairs.

It is also not the cause of the run's headline. **With 14 pairs the check still reported 0 deltas.**
The heading explains the orphans; nothing explains the silence.

**P5. The open row states a 45px gap on a single-child frame (design artefact).** `2682:15359`:
`"gap":{"px":45,"named":{"names":"unnamed","why":"the design states gap as no whole multiple of the
8px base its own spacings fit"}}`. It has exactly one child, so the gap is residual from
`justify: "between"` and means nothing. Correctly flagged as unnamed; correctly ignored.

**P6. Two colours the project's closed token set does not name (design-side).** The design states
`#f3f4f6` for the open row and `#e5e7eb` for every border. The nearest tokens are `--secondary` at
1.06 ΔE and `--border` at 2.10 ΔE. The page takes `bg-secondary` and `border-border`, which is what
the answer itself recommends: "the design taking `--border`, which sits within one notation of
`#e5e7eb` and renames the value rather than repainting it". No token was invented. If the check ever
reads colour on this region it will report both as departures, and the design is the side to change.

**P7. Border-box against Figma's inside stroke (neither side's fault).** Every bordered box reads 2px
larger than its frame. Listed so the table above is not misread as drift.

**P8. The design draws one answer for six rows (design gap).** Only `2682:15359` is open, so only one
answer has copy. An accordion needs six; five were written. They are hidden at every width the check
measures, so they cannot affect a reading.

## The calls, in order

1. `get_metadata(2683:2700)` — the one Figma MCP call. Confirmed the id and the subtree; it dumps the
   queried node, so it could not list the variant's siblings and the `Mode=Dark` question stayed open.
2. `list_tabs` → no server on this worktree. `turbo run dev --filter=design-playground-example`
   (3003 taken by another worktree, landed on 3004), `conciv auth link … --json` from the host
   directory, Playwright persistent profile holding the page. Authorised tab in about four minutes.
   The `No page to call in` path worked a fifth time with no surprises.
3. `design_get` with both URLs on an empty route → `verdict: "not-yet"`, one `setup` hint per frame
   saying the page renders no counterpart, `accounted` 63 rows. Exactly as documented.
4. `design_query from: 'stated'` on each frame → the whole design, 37 and 38 rows, every fill,
   stroke, radius, type style and auto-layout rule with its nearest project token. This is the call
   the page was actually built from, and it is the part of the instrument that works best.
5. `design_components({limit: 40})` → full catalogue, `seeds: {mode: "personalized", source:
   "declared", routes: ["/about-us","/contact","/faq","/pricing-01","/pricing-02","/team"]}` from a
   browser that had only ever been on `/faq`. #1787 holds. `show: 'X'` answered the `available`
   tier with the import line for a component no module imports yet.
6. Build, then `design_get`/`design_check` eight more times, plus `from: 'edges'`, `'ballots'`,
   `'culled'`, `'runs'` to find out why the answers were empty.

## Verdict and intervals on the finished page

```
2683:2700  verdict "unsettled"  pairing {read:"stored", revision:"230"}
           departures 0  readings 0  honoured 0  unpaired 27  pixels.pairs 0
           intervals: 1 evidential  [{"w":1440,"span":[1406,1446],"hints":0}]
                      19 unevaluable in the capped page, 28 in the full answer
           unserved: [360]

2683:2698  verdict "not-yet"   pairing {read:"stored", revision:"228"}
           departures 0  readings 0  honoured 0  unpaired 30  pixels.pairs 0
           intervals: 0 evidential, every one unevaluable, 1440 among them
           unserved: [360]
```

The previous run got real evidence at the two frame widths and `unevaluable` at all eleven bands
between them. This run gets real evidence at one width, `unevaluable` at 28 bands for the desktop
frame and at every band for the mobile frame, and zero properties weighed at the width that was
evidential.

## What I would fix first

1. **I2.** Ten pairs and no hints is the run. Everything else is downstream or cosmetic.
2. **I3.** A second frame that is never measured at its own width is a second frame that does nothing.
3. **I1.** `unsettled` with every list empty should be impossible; the verdict should name its cause.
4. **I7.** A `route` that is recorded but not navigated files measurements against the wrong page.

## Things that were repaired and held

- No `growth` departure fired, and none blocked `done` (#1798). Weak evidence: nothing fired.
- No `reach` departure fired. The previous run had ten, every one closable only by writing a
  dimension. This run wrote no dimension and was asked for none. This is the clearest win.
- `design_components` no longer depends on the visited route (#1787). Strong evidence.
- `design_get` ships no top-level `hints` (#1796). Confirmed: the field is only under `intervals[]`.
- `check` repairs a stale pairing instead of refusing (#1797) — when the tree moved. See I5 and I6.
- No phantom corner radius (#1786). Weak evidence: no radius was read at all.
- Refused claims name their precondition (#1789). Confirmed in `declared`: every entry reads
  `"failed":"place-shared"` with the reason, "the source place that renders this element renders
  more than one element on this page, the way a list or a map does".
