# The register page is built from its design

Fifth acceptance run of the design-pairing instrument, and the first one in which the page was built
**through** the tools rather than from `get_design_context` alone. The page is `/register` in
`apps/examples/design-playground`, built from Figma `OeGlUQ32uOTCQS1uxqMzTL`, frames `3678:6007`
(`Device=Desktop, Mode=Light`, 1440×822) and `3678:6004` (`Device=Mobile, Mode=Light`, 375×742),
passed to `external_design_get` in one array.

Branch `feat/the-acceptance-run-with-nothing-known`, cut at `origin/main` = `b76d4e5962`.

Every number below was read off a live call against `http://localhost:3003/register`, in a 1440×1000
headless page and a second authorised page at 375×900.

## The four numbers

| #   | What                                                           | Reading                                                                                            |
| --- | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| 1   | Negative control — Team design `2683:1097` against `/about-us` | **0 of 45** on-page (45 `unmatched`), `unpaired: 49` — not 0 of 54, see below                      |
| 2   | Positive control — the same design against `/team`             | **45 of 45** on-page, `unpaired: 0`, 49 of 49 seats, score 0.9867, `fit` 0.9867, `decided` 0.7754  |
| 3   | `design_check` reports a GOSPA score                           | **Every run.** 7 checks, 7 `quality.score` values, each reported here with its `fit` and `decided` |
| 4   | Instrument or page?                                            | **5 instrument, 5 page.** Three of the five instrument findings blocked the run outright           |

**45 is not a regression against the 54 of the three previous runs.** The denominator is the
document, and this run's Team document carried `get_metadata` and `get_design_context` and **not**
`get_variable_defs` or the instance expansions, so the design states 45 accounting units here where
it stated 54 there. Both arms were given the same document, so the arms compare with each other —
0 of 45 against 45 of 45 — and neither compares with an earlier run's count, exactly as
`quality.comparison` says of counts read from different design sources.

The goal — zero instrument findings — is **not reached**, and this run is the worst of the five on
that count: the CTA run read 9/2, the Blog run 6/5, the two Pricing runs 4/5 and 4/5, this one
**5/5**. The difference is not noise. Three of this run's instrument findings are blocking defects
that no previous acceptance run could have met, because each needs a page the pairing actually seats
nodes on, and two of them were introduced or first reached by work merged on 2026-12-30.

## The section, and why it is static

**Register**, page `3427:20317`, component set `Register`: a signup card with a logo, two social
buttons, a hairline separator, three labelled inputs, a submit button and a decorative ellipse.
Every asset is a vector — no raster fill, no video, no autoplay — so every node can be compared
against a rendered page.

Unused by any previous run: `docs/` holds a record for hero, features, testimonials, services, faq,
newsletter, blog, cta, contact, navbar, footer, bento, pricing, team, about-us and **login**;
Register has none. (The brief suggested the file was otherwise free; the FAQ section I picked first
turned out to be the subject of `design-the-faq-section-is-built-from-its-design-2026-12-29.md`, so
I changed section before the first `design_get`.)

## The method

The loop the brief asks for, run as written: `get_metadata` on both frames and on every self-closing
`<instance>` until none was left (19 expansions), `get_design_context` and `get_variable_defs` on
both frames, all 24 answers handed in as one `document` on the first `external_design_get`;
`external_design_query` with `from: 'stated'` for the lengths, colours, faces and layout rules to
build from; `from: 'drawn'` for the artwork the page had to carry; markup; `external_design_check`;
fix; check again.

What `recall: true` cost and saved: the document is 47,559 characters over 24 pieces. It was sent in
full **three** times and in two partial forms (18,385 characters of metadata alone, 30,855 of
context alone) — not because `recall` failed, but because the run holds its document per engine
process and I restarted the dev server five times to rebuild the plugin while diagnosing the three
blocking defects. Inside one engine run `recall: true` carried it to 21 further calls at no cost.
Two of the early sends were my own error, and the tool named both: a document without
`get_design_context` answered `unread … "how": "unasked"` naming the call to make, and a document of
context without metadata answered `unreached` naming `get_metadata`.

## Rounds to zero, per frame

`revision` is the pairing the answer rests on; `nodes`/`seated`/`missed` are `quality`'s own counts.

| Frame               | Round | Revision | Verdict     | Departures                  | score  | fit    | decided | nodes | seated | missed |
| ------------------- | ----- | -------- | ----------- | --------------------------- | ------ | ------ | ------- | ----- | ------ | ------ |
| Desktop `3678:6007` | 1     | 1078     | `broken`    | 7 (`flow` ×7)               | 0.8540 | 0.9748 | 0.5472  | 55    | 41     | 14     |
| Desktop `3678:6007` | 2     | 1080     | `unsettled` | 0                           | 0.8551 | 0.9763 | 0.5469  | 55    | 41     | 14     |
| Desktop `3678:6007` | 3     | 1084     | `unsettled` | 0                           | 0.8546 | 0.9756 | 0.5526  | 55    | 41     | 14     |
| Mobile `3678:6004`  | 1     | 1081     | `broken`    | 3 (`stroke`, `flow`, `pad`) | 0.8354 | 0.9752 | 0.5256  | 51    | 36     | 15     |
| Mobile `3678:6004`  | 2     | 1082     | `broken`    | 2 (`stroke`, `pad`)         | 0.8345 | 0.9739 | 0.5202  | 51    | 36     | 15     |
| Mobile `3678:6004`  | 3     | 1083     | `unsettled` | 0                           | 0.8173 | 0.9759 | 0.5447  | 51    | 34     | 17     |

Reading `decided` beside the score, as the brief asks: `decided` sits at **0.52–0.55** on every
round of the built page and at **0.7754** on the positive control. `fit` is 0.974–0.976 throughout
and barely moves. So this pairing is one of high `fit` and low `decided` — the shape
`check-answer.md` names as most likely to move between two runs of an unchanged page — and the
numbers behave exactly as it says they would: the mobile score **fell** 0.8354 → 0.8173 across the
rounds that took its departures from 3 to 0, because the repair that closed them also left two
design nodes unseated (36 → 34 seats), and the desktop score moved in the fourth decimal in both
directions while its departures went 7 → 0. Neither movement says anything about the repair. The
fields that closed were `departures`, `readings` and the `violated` rows under them.

No seat was contested in a way the answer would not stand behind: `outscored` was **empty on every
check**, at both frames, in every round.

## Findings

### Instrument

**I1 — a mapping that stands twice in one place makes the store refuse the whole write.**
_Measured._ Every `external_design_get` and `external_design_check` on the built page failed with
`the design store could not be read or written: Failed query: insert into "edges" …`. With the cause
made legible (I2) the constraint is `UNIQUE constraint failed: index 'edges_pair'`, and with the
writer made to name the row it is `dom-dom|dom:/S0QHjA/UVmjGA/bxFK0Q/S9VCoA/oP_4TA|dom:/S0QHjA/UVmjGA/bxFK0Q/S9VCoA`
— a wrapper standing held twice. `explainedWrappers` mints one edge per wrapper, but `keepExplained`
appends its standings to a mapping that already stands there, and `reviveMapping` kept both in
`standings` while its own `at()` returned one. Any page with a wrapper chain loses every pairing
after its first: an empty `/register` wrote revisions 1070–1073 fine, and every write after the page
was built failed. Fixed in `76c5429086`: a revived mapping keeps one standing per place, and
`rowsOfMapping` refuses a mapping that holds two.

**I2 — a store failure says the statement and never the cause.** _Measured._ The failure above
answered 5,117 characters of SQL text with no constraint name, no parameters and nothing in the
engine log (`grep "Failed query" /tmp/dxaccept3-dev.log` → no rows). `readChain` walked a cause only
while it was an `Error`, and the drizzle/Effect driver hands over an Effect `Cause` whose failure
holds the sqlite error. Fixed in `1f1e3b1824`; the same call now ends `… : Failed to execute
statement: UNIQUE constraint failed: index 'edges_pair'`.

**I3 — a cover anchor the reader refuses wedges every later call on that design frame.**
_Measured, and a regression from work merged today._ `heldByItsOwnPart` (`pairing/cover.ts`, added
by **#1935**, `e1a0f54043`, 2026-12-30) anchors a design node on the element its single expanded
part took, with `relation: 'equivalent'` **and** a cover — which `EdgeSchema` refuses: _"a row
decided inside a cover says how it joins, and that is never an equivalence"_. The writer wrote it,
the reader threw on it. One such row exists in the store's 399,274 edges (revision 1075,
`fom-dom|3501:1112|…/U9Vf8Q`), and after it was written **every** call on frame `3678:6007` failed —
including from a freshly created route `/register-01` that had never been paired. Fixed in
`66701862a3` (the anchor states `contains`) and `76c5429086` (a stored row the contract refuses
reads back as no edge instead of throwing, so one bad row can no longer wedge a run).

**I4 — a design node whose parts take the element it draws stays refused, with no page fix that is
not an invented node.** _Measured._ On the finished desktop page, `3501:1098` and `3501:1099` (the
two `Social button groups`) and `3501:1093` (`Logo`) are `orphan` with `refusedWhy: 'contested'`
(`from: 'edges'`, revision 1084), while their own icon and text seat inside the one `<button>` the
page draws them in. `heldByItsOwnPart` only anchors a node that expands into exactly **one** part,
so a button holding an icon _and_ a label is left contested. The page draws precisely what the
design states; the only page-side closure would be wrapping icon and label in a level the design
does not have. 3 of the 14 unseated desktop nodes are this.

**I5 — a `flow` departure states what the design says and not what the page does.** _Measured._ The
seven round-1 departures each carry `axis`, `wrap`, `align`, `justify` from the design and the page
element's key, and nothing the page was read as; the page's own reading (`observed: "axis=column,
wrap=none, align=stretch, justify=start"`) is only in `readings[].seen[].says`, which `unsent` had
cut to 6 of 16. Acting on the departures needed a second call at `limit: 20`. Small, but it is the
one list the skill tells you to count faults in.

### Page

**P1 — five column groups and the social row leave `align: stretch` where the design states
`align: start`.** Seven `flow` departures, `suspect: 'page'`, closed with `items-start`.

**P2 — `<main>` took `main-content` and did not centre it.** The design states `align: center,
justify: center` for `3501:1085`; the page read `align=start, justify=start` at
`register.tsx:74`, because the centring sat on an inner `<section>`. Closed by making `<main>` the
section.

**P3 — the mobile card seated one level out.** The page carried a container the mobile frame does
not have, so `3501:1168` (the card) seated on it: `stroke` observed `0px` against the design's 1px
`--border`, and `pad` observed `32px` at `3501:1169` against `none`. Closed by making that container
a box only at the wide frame (`contents xl:flex …`) — a rule, not a number. The repair needed
`external_design_get({repair: true})` first: the check answered `unvouched` at the old revision,
exactly as the skill says a style-only edit behaves.

**P4 — a native input has no inner elements, so nine design nodes stay unpaired.** Each `Inputs`
instance states `Input` → `Frame 147` → the placeholder text; the page draws one `<input>` with a
`placeholder` attribute. 9 of the 14 unseated desktop nodes. Open: closing it means building three
fake elements per field.

**P5 — the logo is a lettermark, not the `shadcnspace.` vector.** The design's `Logo` draws a
12,740-byte SVG the store keeps; the page draws `sh` in a circle, because this run may not add
images to git. 2 unseated nodes.

## What the tools told me, and what I had to find another way

Told me, in their own words, with no source reading: that my first document was missing
`get_design_context` and my second was missing `get_metadata` (`unread`, `unreached`); every
departure above with its design node, its page element and its source line; the colours, fonts,
paddings and the project's own class names for them (`from: 'stated'` — `bg-primary` for `#030712`,
`--card`, `rounded-[12px]`, `gap-6`, `--text-2xl`); the decorative ellipse's artwork as an SVG with
`fill="white" fill-opacity="0.1"` and both social marks (`from: 'drawn'`), which is how the page
carries them without an asset in git; why three nodes are refused (`from: 'edges'`,
`refusedWhy: 'contested'`); and, once I3 was reached, the exact contract the stored row broke.

Had to find another way: the cause of the blocking store failure. The answer named the statement and
not the constraint, the engine log held nothing, and the only way through was to read the plugin's
source, patch the error reader, restart the dev server and ask again — three restarts of
diagnosis before the first useful sentence. That is I2, and it is why I2 matters more than its size
suggests: without it the run ends at "the store could not be written" with nothing to act on.

## What refuted the brief

- **"Every instrument finding from all three previous acceptance runs is closed or refuted … any
  instrument finding you report is new."** True in the sense meant, and the count is five, three of
  them blocking. One (I3) is a regression from **#1935**, merged the same day.
- **"A fresh acceptance run … produces zero findings that are instrument defects."** Not reached,
  and not nearly: the instrument could not store a pairing for this page at all until three fixes
  landed in this branch.
- The brief's list of built sections omitted `faq`, which has a run record from 2026-12-29. Picking
  a section by `apps/examples/design-playground/src/routes/` alone is not enough; `docs/` is the
  record of what a previous run used.
- `quality.score` behaved exactly as `check-answer.md` warns and the brief predicted: it fell while
  the page improved. Reporting `decided` beside it is what made that legible rather than alarming.

## Suites to run

Mine were not run — every gate is yours. In order:

- `turbo run test --filter=@conciv/plugin-design-experimental`
- `turbo run typecheck --filter=@conciv/plugin-design-experimental`
- `turbo run typecheck --filter=design-playground-example`
- `pnpm format` (oxfmt was run over the touched files; the repo-wide check is yours)

The three plugin commits each carry their own check: the cover anchor is asserted against
`EdgeSchema` in `a-node-does-not-contest-its-own-expansion.unit.test.ts`, which also reads a stored
row that breaks the contract back as no standing; the duplicate standing is asserted in
`wrappers.unit.test.ts`, where a mapping that already stands where a wrapper stands keeps one
standing there.

## After the gate

The maintainer's gate failed one test — the assertion this run added for the duplicate-standing
fix — and it was right to. `carried.edges` held 8 where `paired.length + wrappers.length` is 7, and
the eighth edge is `dom-dom | dom:w1 | dom:c0`, the wrapper edge a second time: `keepExplained`
appends its wrappers to a mapping whose `edges` already hold them (`pairing/wrappers.ts:145`), and
the de-duplication of `76c5429086` had landed on `standings` alone.

The write path was never at risk — `rowsOfMapping` reads its rows off `standings`, which is why the
standings assertion above the failing one passed and why `UNIQUE … 'edges_pair'` cannot come back
through this shape — but every later pass over `mapping.edges` saw one pair twice. Fixed in
`6d95bf712f`: a revived mapping keeps one edge per place as it already keeps one standing. Measured
against the test's own fixture: `carried.edges` 8 to 7, the duplicate place `dom-dom|dom:w1|dom:c0`
gone, one `dom-dom` standing, `runs` 2.

## Commits

| Commit       | What                                                                |
| ------------ | ------------------------------------------------------------------- |
| `1c7768d772` | `feat(design-playground)`: the register page, both frames           |
| `66701862a3` | `fix(design-experimental)`: a seat inside a cover says how it joins |
| `76c5429086` | `fix(design-experimental)`: a mapping stands once in a place        |
| `1f1e3b1824` | `fix(design-experimental)`: a store failure says what refused it    |
| `6d95bf712f` | `fix(design-experimental)`: a mapping holds one edge per place      |
