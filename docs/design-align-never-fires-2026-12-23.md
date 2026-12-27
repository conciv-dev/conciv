# The align hint asks whether the page dropped a push to the end, and no graded design pushes anything to the end

Date: 2026-12-23. Base: `chore/a-field-nothing-reads` at `1bfee0b039`. Read-only measurement; no
behaviour changed and no test was added, so `testBudget` is unchanged.

The question "why does `readAlign` never fire" has been asked twice and answered once. This is the
answer, so the third asking is a read rather than an investigation.

## What the hint is about

`readAlign` (`src/hints/hint-reader.ts:558`) reports one thing: **the design pushes its last child to
the end of its parent and the build does not.** It is the position channel's only live producer. The
scorer that was written for that channel, `scorePlacement` in `src/check/spacing-scorer.ts`, is not
reached — its input `Stated.separation` is `null` at all eleven mint sites in
`src/check/stated-tree.ts` — so the comparison happens in the reader and `pushed()` in
`src/check/delta-machine.ts:300` correctly reports `violated` without comparing again.

## The two conditions it needs

It measures **inter-sibling slack**: the distance from a predecessor's end to the next child's start,
along the parent's axis.

```
const pushed = (layout.gap ?? NO_LENGTH) + lengthPx
if (slack(previous.node.box, input.node.box) <= pushed) return []   // the design must push
if (slack(previous.dom.box,  input.dom.box)  >  pushed) return []   // the page must not
```

So a hint exists only when the design leaves **more** room before its last child than the gap it
states, and the page leaves the gap. Both sides pushing is agreement and is correctly no finding;
neither side pushing is the same.

## Why the corpus contains neither condition

In a start-packed or centred flex container with a fixed `gap`, children sit **exactly** `gap` apart,
so slack equals the gap and the design-side check fails at `0 > 2`. `justify-center` shifts the whole
group within its parent and leaves the gaps between siblings untouched, because `slack()` reads
predecessor-end to successor-start. Only `justify-between`, `justify-end` on a non-filling row, or an
auto margin on the last child put slack beyond the gap.

Across the four graded designs — `test/fixtures/playground/*.get_design_context.json`, the inputs the
four playground runs read:

| construct that puts slack beyond the gap                             | occurrences |
| -------------------------------------------------------------------- | ----------- |
| `justify-between`                                                    | **0**       |
| `justify-end`                                                        | **0**       |
| `ml-auto` `mr-auto` `mt-auto` `mb-auto` `ms-auto` `me-auto` `m-auto` | **0**       |
| `space-x-*` `space-y-*`                                              | **0**       |
| `justify-center`                                                     | 43          |

576 class lists in all, of which 195 carry `flex` and so return a non-null `autoLayout` from
`readAutoLayout` (`src/figma/mcp-facts.ts:142`, whose only gate is `classes.includes('flex')`); 63
carry `flex-col` and 157 carry a `gap-*`. The structure around it: 334 design nodes, 153 parents, 126
of them with two or more children, 303 children in those, so the last-sibling gate discards 51 of 177
sibling relations and all of that loss sits in the 21 parents with three or more children. **The
autoLayout gate discards nothing and the last-sibling gate discards little. The slack threshold is the
whole filter, and it screens on a design property this corpus has none of.**

What the runs concluded agrees: of 115 violated findings across the four runs — `escape` 93, `flow`
12, `pad` 5, `text` 4, `gap` 1 — **`align` is 0**.

### What this rests on, so nobody re-derives it from a cleaner source

There is no cleaner source. **`design_query` was blocked**: a dev server was up on the graded route
(`/pricing-02`, port 3077) and every call refused with _"tab … is open on two conciv engines … ask the
user to close one of the browser tabs"_, which needs a browser tab closed and not a server killed. Even
reachable it could not have answered the autoLayout question: `observations` has no `autoLayout`
column, and `seenDesign` (`src/store/seen.ts:51`) writes every design node with `appearance: null`.

So the counts above are the product's own gate condition applied to the product's own committed input,
not a re-derivation of the Tailwind parse. Controls on every zero: the same read returns 43
`justify-center`, and `flex` 195, `flex-col` 63, `gap-*` 157; the match is on the prefix `justify-`,
a superset of the four keys `JUSTIFIES` holds; the four designs contain 110 of the 110 design node ids
the judgement names, 0 missing, which is the control against the colon-bearing keys that have silently
emptied a query before; and the product's own 12 `flow` findings prove the `autoLayout` gate opens on
these runs, since `readFlow` is emitted unconditionally wherever `layout` is non-null.

The 195 is class lists, not FOM nodes: mapping each list to a node id needs the parse in
`src/figma/mcp-fom.ts`. It establishes that flex containers are plentiful, not their exact count. The
align zero covers violated findings only; an align hint downgraded to advisory on an unconfident pair
would not appear in the judgement, though §"two conditions" says it could not be minted at all.

## What a corpus would need to exercise the channel

This is the half worth acting on. The thesis suite proves `align` on a synthetic design node, so the
channel has a case that can fail — but **no real page has ever tested it**, and a channel proved only
on a fixture is proved against our own idea of the departure rather than against a build.

One pair would do it: a design whose parent carries `flex` and whose distribution leaves the last
child beyond the gap — `justify-between` is the canonical case — paired against a page that renders
that child at the gap, because the build dropped the distribution. That is a single row in a pricing
header or a card footer, and it exercises the whole position channel end to end for the first time.

Until such a pair exists, two things stay unestablished and should not be read as settled. The hint's
threshold is `lengthPx` (2px, the length tolerance) where the position tolerance `alignmentPx` is 1px
and `TolerancesSchema` refines `positionIsTighterThanLength` — but with slack **equal** to the gap in
every frame measured, the check fails by `0 > 2` and would equally fail by `0 > 1`, so the constant has
never been spent and the choice between them is downstream of the corpus, not independent of it. And
`scorePlacement`'s two-regime rule, the one the research argued for, has never run against real
geometry at all.

## Three layers, and the frame that separates them

`Stated.channel`, `angleDegrees` and this are all layers that look unused, and they are not the same
kind of unused. The distinction that separates them is **whether the code has input**.

A **zero with no input** is latent. Nothing reaches the path, so nothing it does can be wrong today,
and the cost of leaving it is the cost of the day a corpus arrives that does reach it.

A **zero with real input** means the path runs and produces nothing, which is a finding in itself —
but only until someone names the condition that would make it produce something and shows the corpus
does not contain it. Once that reason is written, the zero is a **coverage gap**, not a defect. A zero
with input and no nameable reason is the one to worry about.

Against that frame, as of this date:

| layer                                                     | state                                                                                                                                           | what it costs to leave                                                                                                                                                                                                                                                                                                                   |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `readAlign` / the position channel                        | a zero with real input **and a written reason** — correct, silent, unexercised                                                                  | a coverage gap: one graded pair with a dropped `justify-between`. Not a code change.                                                                                                                                                                                                                                                     |
| `Stated.channel`                                          | neither input nor output: the field is minted at eleven sites and read nowhere, and `StatedTree` is never stored, so no reader has ever seen it | near-free to keep. The dimension's cheap half is present; its expensive half is per-channel counts on the `runs` row, which is a store migration.                                                                                                                                                                                        |
| `readSolid`'s gradient drop, and `angleDegrees` behind it | a **zero with no input**: 0 gradient paints against 109 solid in the live Figma document, 0 in all four playground designs                      | latent. The drop is shaped wrongly — a gradient-filled node mints no colour statement and reads as _nothing was stated_, which is a miss returned as a non-observation — but it has never fired. Carrying a gradient before there is a scorer for it would state something nothing scores, so the order matters when a gradient arrives. |

None of the three is producing a wrong answer. The plugin's unwired layers are **unexercised rather
than broken**, and the useful question to ask of a green channel is not "does this assert something
that can fail" but **"is the code this test exercises the code a run executes"**. `scorePlacement`
fails that question by a count of eleven nulls. `readAlign` passes it, and then fails a different one:
nothing it has ever been asked about could have made it speak.
