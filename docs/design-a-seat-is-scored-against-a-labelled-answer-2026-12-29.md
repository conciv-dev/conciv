# A seat is scored against a labelled answer

The audit of eleven acceptance runs
([would an invariant have caught it](design-would-an-invariant-have-caught-it-2026-12-29.md)) found that
5 of 71 instrument reports were catchable by a check on the instrument's own answer, 13 at the ceiling,
because no field of an answer establishes which element the author meant. This run builds the missing
ground truth for one frame, scores the instrument against it, and reports what the probe protocol did and
did not establish.

**The protocol works.** On the Features frame it confirmed four labels positively — a change to one line
moved that design node's reading onto that line — and detected two wrong seats, where a change to the line
the author wrote produced no reading at all. **Today's score is 4 right, 2 taken wrongly, 0 refused of six
labelled seats on the right page, and 6 of 6 correctly refused on the wrong page.** The two wrong seats are
the parent/child alternatives the audit named at revision 396, still wrong at revision 488.

**One of the six starting revisions produced labels. Five could not.** The four routes those five revisions
measured are not on `origin/main`.

## What was measured, and against what

Branch `test/a-seat-is-scored-against-a-labelled-answer` at `origin/main` **e0101a6ed3**. Dev server for
`design-playground-example` on port 3009, one tab at viewport 1440x900, logged in by a one-time link. The
design is `https://www.figma.com/design/OeGlUQ32uOTCQS1uxqMzTL/Shadcn-Space?node-id=2570-1747`, read with
`document: null`, so `served.designSource` is `the Figma REST API` on every call below. The store this run
wrote to is the same local `mapping.db` the audit read; I took a copy before starting and bound every
historical count at **revision 477**, the last revision in that copy. This run added revisions **478 to 488**.

The design withheld variable names on every read: Figma answered 403 for `file_variables:read`, leaving 41
variables unnamed across 34 binding nodes. That is the audit's Q13/T1/B1/F1/H1 family. It is not filed as a
defect and it does not reach any label below, all of which rest on geometry, paint and layout.

## The six starting revisions

| Revision | Route       | Design node | Label made | Why                                                              |
| -------- | ----------- | ----------- | ---------- | ---------------------------------------------------------------- |
| 309      | `/bento`    | 3678:5042   | no         | route added on `3801f2fae5`, not on `origin/main`                |
| 331      | `/hero`     | 2262:8883   | no         | route added on `9a65e427e1`, not on `origin/main`                |
| 361      | `/login`    | 3678:6002   | no         | route added on `6135fbd6fd`, not on `origin/main`                |
| 371      | `/navbar`   | 2683:3451   | no         | route added on `6e2c4dd0b8`, not on `origin/main`                |
| 382      | `/navbar`   | 2683:3450   | no         | same route                                                       |
| 396      | `/features` | 2570:1747   | **yes**    | route is on `origin/main` at **e0101a6ed3**, the commit under it |

`apps/examples/design-playground/src/routes/` holds `about-us`, `contact`, `faq`, `features`, `index`,
`pricing-01`, `pricing-02` and `team` at this commit. A probe changes the page and reads what follows, so a
page that does not exist cannot be probed and no label about it can be made. Cherry-picking four unmerged
routes into this branch would make labels about a page no commit of `main` serves, which is the opposite of a
label that reproduces.

**The defect at 396 reproduces unchanged.** The audit measured the outer card and its child both seated on
`…/UcQc4A/RPq3fg`, the inner winning 3.6132 to 3.5117. In my copy of the store, `ballots` at revision 396 reads
exactly those two scores in that order. At revision 478, on this commit, the same two design nodes are seated
on the same element, and so are a second pair the audit filed as X1/X2:

```
2071:11929  ->  …/X1lxzg/UcQc4A/RPq3fg   matched 0.9730
2071:11930  ->  …/X1lxzg/UcQc4A/RPq3fg   matched 0.9706
2071:11939  ->  …/X1lxzg/DalaQw/VUNBfA   matched
2071:11940  ->  …/X1lxzg/DalaQw/VUNBfA   matched
```

## What the design states and what the page builds

Read with `external_design_query({from: 'stated'})`, which reads the design source and no table, so it says
nothing about any pairing. The frame draws three cards, each as two nodes: a slot that carries no paint and
lays its child out in a row, and a card that carries the fill, the 1px stroke and the 12px radius. The second
card is the one drawn the other way round — the card paint outside, a panel with a 4px top stroke inside.

| Design     | Box at 1440      | Paint                                          | Layout                             |
| ---------- | ---------------- | ---------------------------------------------- | ---------------------------------- |
| 2071:11919 | 368x304 @144,268 | none                                           | row, align center, grow            |
| 2071:11920 | 368x304 @144,268 | #ffffff, 1px #e5e7eb all sides, r12            | column, gap 32, pad 40/32          |
| 2071:11929 | 368x304 @536,268 | #ffffff, 1px #e5e7eb all sides, r12, shadow/lg | column, gap 10, pad 0, width fixed |
| 2071:11930 | 368x304 @536,268 | none, #030712 top side only at 4px             | column, gap 32, pad 40/32          |
| 2071:11939 | 368x304 @928,268 | none                                           | row, align center, grow            |
| 2071:11940 | 368x304 @928,268 | #ffffff, 1px #e5e7eb all sides, r12            | column, gap 32, pad 40/32          |

`src/routes/features.tsx` builds six matching elements, read off the file itself:

```
62  <div className={SLOT}>                                            row, items-center, no paint
63    <div className={`${PANEL} ${CARD}`}>                            card paint, gap-8 px-8 py-10
67  <div className={`flex ... shadow-lg ... ${CARD}`}>                 card paint and shadow, no padding
68    <div className={`${PANEL} w-full border-t-4 border-card-foreground`}>  4px top border, gap-8 px-8 py-10
72  <div className={`${SLOT} rounded-[12px]`}>                         row, items-center, no paint
73    <div className={`${PANEL} ${CARD}`}>                             card paint, gap-8 px-8 py-10
```

`CARD` is `rounded-[12px] border border-border bg-card`; `PANEL` carries `gap-8 px-8 py-10`; `SLOT` is
`flex w-full items-center xl:min-w-px xl:flex-1`. Every design node above has exactly one page element whose
paint and layout it states, and no two design nodes state one element. **There is no legitimate cover in this
frame**, so a shared seat here is a wrong seat and not a model the answer allows.

Geometry alone cannot settle it, which is why the solve went the way it did. `from: 'observations'` at
revision 483, width 1440:

```
…/UcQc4A         535.33, 270   369.34 x 310     (line 67)
…/UcQc4A/RPq3fg  536.33, 271   367.34 x 308     (line 68)
```

The design states 536,268 and 368x304. The child's x and width are the nearer on both, by about 1px. The
paint is not near at all: line 67 carries the fill, the 1px `--border` stroke, the radius and the shadow the
design states; line 68 carries no fill, no radius and a 4px top border in a different colour.

The key-to-line mapping comes from `places[].source`, which reads the stamps the dev server writes and the
module's own openings. It does not depend on which design node was seated: line 68 and line 73 were read for
`…/UcQc4A/RPq3fg` and `…/DalaQw/VUNBfA` under every seating the probes produced, including the ones where the
seat moved.

## The probe protocol

### Step 1, an irrelevant wrapper: passes

A bare `<div>` was wrapped around the block at lines 79–89, a sibling subtree of the cards, then
`external_design_get({repair: true})`. Every one of the four seats came back on the same element with the same
line, confidence moving in the fourth decimal (0.9730 to 0.9781 for 2071:11929). **A change away from the
cards moved no seat.** Keys survived the edit, as `key-machine.ts` carries them across a diff rather than
reminting them.

### Step 2, paint on the intended target only

Five probes, each a one-line edit, each followed by `get({repair: true})`, `check` and
`query({from: 'findings'})` at the revision the check named.

| Probe | Line changed | Change                                  | Design node whose reading should follow | Followed |
| ----- | ------------ | --------------------------------------- | --------------------------------------- | -------- |
| 1     | 67           | `border` 1px to `border-[7px]`          | 2071:11929                              | **no**   |
| 2     | 73           | `border-border` to `border-destructive` | 2071:11940                              | **yes**  |
| 2     | 67           | same                                    | 2071:11929                              | **no**   |
| 3     | 63           | `border-border` to `border-destructive` | 2071:11920                              | **yes**  |
| 4     | 72           | `items-center` to `items-end`           | 2071:11939                              | **no**   |
| 5     | 62           | `items-center` to `items-end`           | 2071:11919                              | **yes**  |

What each one measured:

- **Probe 1, revision 480.** No finding of that revision reads `7px` anywhere, and 2071:11929's border-color
  reading stayed at `oklch(0.1296 0.0274 261.69)` — the colour of line 68's `border-card-foreground`. The
  revision did produce a reading that names the right element in words: a `painted-by` advisory reading
  `rgba(0, 0, 0, 0) on …/UcQc4A/RPq3fg, painted by …/UcQc4A 1 above`. The 7px edit also unseated 2071:11930,
  whose `reach` reading then says `child 1 of 1, Frame 2087328195, is paired to nothing on the page`.
  **Border width is not a property this frame reports at all**: the findings of revision 481 carry
  `growth`, `escape` on `border-color`, `border-radius` and `box-shadow`, `pad`, `flow` and `painted-by`, and
  no `border-width`. The audit's finding 26389 read `4px` at revision 396 under commit `d515b5bc5e`, so that
  reading existed then; whether the reader stopped emitting it or this frame never earned one, this probe
  cannot say. A width probe establishes nothing here, which is why the remaining probes use colour and
  alignment.
- **Probe 2, revision 482.** `border-destructive` was painted on line 67 and line 73 together.
  2071:11940's border-color reading moved to `oklch(0.577 0.245 27.325)` at line 73 and turned honoured into
  violated. 2071:11929's stayed at `oklch(0.1296 0.0274 261.69)`. One edit, one follow, one refusal to follow,
  in the same answer.
- **Reverted, revision 483.** 2071:11940 returned to `oklch(0.922 0 0)` and honoured; the seats returned to
  the baseline. The probes are reversible, so what they showed was caused by them.
- **Probe 3, revision 484.** 2071:11920's border-color read `oklch(0.577 0.245 27.325)` at line 63.
- **Probe 4, revision 485.** 2071:11939's flow reading stayed at line 73 reading
  `axis=column, align=start`, against the design's `axis=row, align=center`. Nothing anywhere read
  `align=end`.
- **Probe 5, revision 486.** 2071:11919's flow reading at `…/bYDWTg` read
  `axis=row, align=end` and turned honoured into violated. The same answer still shows 2071:11939 at line 73
  reading `align=start`, unmoved.

Probes 2, 3 and 5 are the protocol's positive half on three different reading kinds: a colour on a correctly
seated card, a colour on another, an alignment on a slot. Probes 1, 2 and 4 are its negative half: the paint
and the alignment the author wrote on the element they meant produced no reading for the design node that
states it.

**Two labels have no positive probe.** 2071:11919 and 2071:11939 are slots the design gives no paint, so
colour cannot probe them and only alignment can; 2071:11919 took that probe and followed, 2071:11939 took it
and did not. 2071:11930's label rests on its own readings staying put through every probe of its neighbours
rather than on a change of its own, because changing the 4px top border changes the only paint that
distinguishes it from the element above.

## Today's score

Revision **488**, the page as `origin/main` has it, `/features` at 1440.

```
edges   total 42   {matched: 38, orphan: 4}   unevaluable []
quality score 0.9232   nodes 40   seated 36   missed 4
verdict broken
```

| Design     | Labelled line | Seated line | Answer |
| ---------- | ------------: | ----------: | ------ |
| 2071:11919 |            62 |          62 | right  |
| 2071:11920 |            63 |          63 | right  |
| 2071:11929 |            67 |      **68** | wrong  |
| 2071:11930 |            68 |          68 | right  |
| 2071:11939 |            72 |      **73** | wrong  |
| 2071:11940 |            73 |          73 | right  |

**Right page: 6 taken, 4 right, 2 taken wrongly, 0 refused.**

The wrong-page control extends the mechanism the Features record already used — navigate the same tab with
`external_tanstack_navigate`, call `external_design_get` with `document: null`, count with
`external_design_query({from: 'edges', where: 'kind == "fom-dom"'})`. The Features design against
`/about-us`:

```
route        /about-us
edges        total 40   {orphan: 40}   unevaluable []
accounted    36         {unmatched: 36}
unpaired     40
regions      [{region: {model: "fom", key: "2570:1747"}, verdict: "unsettled"}]
```

**Wrong page: 0 taken, 6 of 6 labelled seats correctly refused.** `unevaluable` is empty, so the count
establishes itself.

Over the twelve labelled answers — six seats on the right page and six refusals on the wrong one — the
instrument is right on **ten**. That number says a seat is right. `quality.score` 0.9232 at the same moment
says how well evidenced the pairing is, and is silent on the two wrong seats: both are `matched` at
confidence 0.973 and 0.981.

## What this does not establish

- **One frame.** Six labels on three cards of one region. Nothing here estimates the rate of wrong seats on
  any other frame, and the audit's argument that the defect set is open is untouched by six labels.
- **No label for the free-candidate family.** Revisions 361 and 371 are on routes this commit does not serve.
  Nothing in this run probes a refusal where a candidate sat free, and nothing probes a shifted sibling.
- **The score is of a pairing, not of the reader.** Probe 1 showed the reader measuring its chosen element
  correctly, which is the audit's sentence restated: both wrong seats produce internally consistent answers.
- **A property the frame never reports cannot be probed.** Border width reported nothing here. A probe that
  changes a property the reader is silent about looks exactly like a wrong seat, so a probe is only evidence
  once a second probe of the same property has followed somewhere.
- **The store is not a fixed corpus.** It held 11,280 findings over 150 revisions through 398 when the audit
  read it, 477 revisions when I copied it, and 488 after this run. Every historical count above is bound at
  revision 477 and every count of this run names its revision.

## What is in the repo

- `packages/plugins/design-experimental/test/fixtures/labelled-seats/features-2570-1747.json` — the six
  labels, each with what the design states, what the page builds, the probe that was run and what followed.
- `packages/plugins/design-experimental/test/fixtures/labelled-seats/features-2570-1747.answered.json` —
  what the instrument answered at revision 488 and on `/about-us`, recorded so the score reproduces without a
  live page. The labels were not read off this file.
- `packages/plugins/design-experimental/test/utils/seat-score.ts` — `scoreSeats`, which takes labels and
  seats and answers right, wrong, refused and absent.
- `packages/plugins/design-experimental/test/unit/labelled-seats.unit.test.ts` — scores both controls and
  asserts that the seats scored wrong are exactly the labels whose probe never followed. That assertion is
  the one that would fail if a future pairing moved a seat without the label moving with it.

## Reproducing the live score

With a tab on `/features` at 1440 on a server for this worktree:

```ts
const DESIGN = 'https://www.figma.com/design/OeGlUQ32uOTCQS1uxqMzTL/Shadcn-Space?node-id=2570-1747'
const LABELS = {
  '2071:11919': 62,
  '2071:11920': 63,
  '2071:11929': 67,
  '2071:11930': 68,
  '2071:11939': 72,
  '2071:11940': 73,
}
const got = await external_design_get({
  design: DESIGN,
  page: null,
  region: null,
  document: null,
  repair: true,
  limit: 400,
})
const checked = await external_design_check({
  region: {model: 'fom', key: '2570:1747'},
  page: null,
  document: null,
  limit: 400,
})
const findings = await external_design_query({
  from: 'findings',
  route: '/features',
  revision: checked.pairing.revision,
  limit: 1000,
})
const edges = await external_design_query({
  from: 'edges',
  route: '/features',
  revision: checked.pairing.revision,
  where: 'kind == "fom-dom"',
  limit: 400,
})
const lineOf = new Map(got.places.filter((p) => p.source !== null).map((p) => [p.target.key, p.source.line]))
for (const f of findings.results)
  if (f.sourceLine !== null && !lineOf.has(f.pageKey)) lineOf.set(f.pageKey, f.sourceLine)
return Object.entries(LABELS).map(([design, line]) => {
  const seat = edges.results.find((r) => r.leftKey === design)?.rightKey ?? null
  return {design, labelled: line, seated: seat === null ? null : (lineOf.get(seat) ?? null)}
})
```

The wrong-page control is the same program after `external_tanstack_navigate({to: '/about-us'})`, with
`/about-us` as the route, where every `seated` must be `null`.
