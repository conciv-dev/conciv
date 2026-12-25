# Does an agent holding these tools build a closer page?

Everything this plugin reports today answers a proxy question: _given a page someone already wrote, does the
tool find the ways it departs from its design?_ The product claim is different and has never been measured:
_does an agent holding these tools produce a page that departs less?_

This is the design of that measurement. It is written so it can fail.

## Why the one Figma file is enough for it

The objection to the current corpus — one file, two pages — is about generality, and it is right. It does not
apply here, because this experiment does not ask whether the tool generalises. It asks whether it helps, and
one design is enough to ask that, provided the same design is used by every arm.

What the file gives:

- `OeGlUQ32uOTCQS1uxqMzTL`, frame `2547:18355` (`/pricing-02` desktop, 1440) and `2547:18354` (375).
- 91 nodes in the desktop frame: 39 frames, 28 text, 20 component instances, 3 lines. Real structure.
- The current implementation is `apps/examples/design-playground/src/routes/pricing-02.tsx`, 121 lines.
  Small enough that a fresh agent can rebuild it in one sitting, which is what makes repetition affordable.
- A person has written down six specific departures of that implementation from the design, in
  `test/fixtures/graded/playground-2026-12-22.json`, and the grade scores against them.

That last point is the hard part of any study of this kind, and it already exists here.

## The question, stated so it can be answered wrongly

> Given the same design and the same instruction, does an agent with `design_get` / `design_check` /
> `design_query` produce an implementation with fewer departures from that design than an agent without them?

A negative answer is a real result and must be reportable without anybody having to rephrase it.

## The arms

Every arm gets the same instruction, the same model, the same repo state, and a fresh worktree. They differ
in one thing only.

| arm                      | what it has                                                                                                                                              |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **B — design, no tools** | the instruction, the design's exported PNG, and the Figma file through the normal Figma MCP (`get_design_context`, `get_metadata`, `get_variable_defs`). |
| **C — tools**            | everything in B, plus `design_get`, `design_check` and `design_query` against its own running page.                                                      |

**Two arms, and B is the one that makes this honest.** The comparison is "our tools versus already having
the design", which is the claim the product makes and the only one it can lose.

A third arm was considered and cut: an agent with the PNG and no Figma access at all. It measures "our
tools versus guessing", which nobody disputes, and a floor nobody argues about is not worth the runs. Add
it only if B and C come out level and the question becomes whether the design access is doing anything.

## The instruction

One prompt, identical in every arm but the paragraph naming what is available. It must not name any of the
six judged departures, or any of the properties they concern (typeface, radius, casing, column widths, badge
geometry). Steering an arm toward the answer key invalidates it. Write the prompt, then read it back
specifically hunting for that leak.

The task: implement the route at `/pricing-02` from the Figma frame, as a TanStack route in the playground
app, using the project's existing component library and tokens.

## How a result is scored

For each produced implementation, run the existing grade against the same judgement:

```
pnpm run grade
```

and report `real`, `false`, `unaccounted` and the `predictions:` line.

**The primary measure is the predictions line**, not `real`. `real` counts places a departure was found and
rises when one departure appears at more nodes; it moved 83 → 201 today while the honest unit, causes, fell
42 → 34. The six predictions are a person's list of what is actually wrong, so the number to report is how
many of the six the produced page is _free of_.

Secondary, and worth recording per run: total departures, cause groups, and whether the page renders at all.

## Where the machinery lives, which is almost nowhere

**No runner script, no harness, no `scripts/experiment.ts` in this package.** The pieces already exist and
the experiment is a person using them in order:

- **Running an arm** is `herdr worktree create` then `herdr agent start` with a brief — the same thing every
  lane in this repo already is. An arm is a lane with a prompt, not a new kind of object.
- **Scoring a result** is the one piece that does not work yet, and the spec first claimed it did. `pnpm run
  grade` **cannot score a page this experiment produces.** It is wired to the existing implementation at
  four points (`scripts/grade.ts`, `test/utils/grade/through-tools.ts`):

  ```ts
  readJudgement(LABELLED_PLAYGROUND) // one fixed judgement file
  for (const pair of PLAYGROUND_PAIRS)
    // one fixed list of four pairs
    Layer.succeed(PageShots)(playgroundShots()) // recorded shots, not a live page
  pageWidthsThePlaygroundCannotChange() // a stub whose read and put both fail
  projectVocabularyLayer({root: PLAYGROUND_PROJECT})
  ```

  It replays four recordings of the page that already exists. Pointed at a newly built page it would score
  the old one and report a number that looks right.

  **This is the real work of the experiment, and it is in the package rather than beside it**, because it is
  the same gap that stops the tool being measured on any second page: the grade can only grade what was
  recorded for it. Making it take a judgement, a pair list and a live page is a change to `grade.ts` and the
  layer stack behind it — a parameterised entry point, not a runner script, and the same change a second
  Figma file would need anyway.

  Until that exists, a result can be scored only by hand against the six predictions, which is honest but
  does not scale past the first pair of runs.

- **Recording a run** is a row in a markdown table in a results document beside this one, written by whoever
  ran it.

That is the whole apparatus. If a future reader finds a `run-experiment.ts` here, something went wrong:
this package is the thing under measurement, and a measurement harness living inside the thing it measures
is how a tool starts scoring itself.

Two things genuinely do not exist yet, and both are prose rather than code:

- **The brief**, in `/tmp/lane-briefs/` like every other, differing between arms only in the paragraph
  naming what the arm may use.
- **The results document**, created when the first pair of runs is scored.

If the scoring ever needs an option the grade does not have — a judgement at another path, say — that is a
flag on `scripts/grade.ts`, which is already a parameterised entry point with `parseArgs`. It is not a new
script.

## Rules the measurement has to obey, each from a mistake already made here

- **Same prompt, one difference.** Otherwise the experiment measures prompting.
- **n > 1 per arm.** Agents vary run to run; a single run per arm proves nothing. At 121 lines, five runs an
  arm is affordable and is the floor.
- **The judgement is never edited for this.** The six predictions describe the _current_ implementation. A
  produced page that departs differently is a new finding, and belongs in a new document, not in that file.
- **Score every arm with the same instrument, including the arms that did badly.** A run that produced a page
  that does not render scores as a failure, not as a missing data point.
- **Report the arm that wins even when it is B.** This document exists to be able to say the tools did not
  help.
- **Each run is a fresh worktree.** A warm store would let a later run read back an earlier one's pairing,
  which is the bug fixed today as CONCIV-277 and the exact way this measurement would quietly corrupt itself.
- **Rebuild the plugin before any arm runs.** The dev server loads `dist/`; a stale build means arm C is
  really arm B. This cost a day on 2026-12-24.

## What this cannot tell you

- Whether the tool generalises past this design. That needs a second built page and is a different study.
- Whether a person would prefer the output. Departure count is not taste.
- Whether the tool helps on a page that already exists and needs _fixing_, which is the other half of the
  product and wants its own arm later: hand each arm the current implementation and ask it to close the gap.

## The cheapest first cut

The order matters, because the scoring gap above means a run cannot be scored yet.

1. **Make the grade take its judgement, its pairs and its page as arguments.** Until this exists nothing
   downstream can be measured, and it is the same change a second Figma file needs, so it is not work spent
   only on this experiment.
2. **One run of B and one of C**, by hand, scored. Not a conclusion — a check that the arms can be driven and
   that the prompt does not leak the answers. If arm C cannot be driven end to end by an agent that did not
   write these tools, that is the first finding and it arrives in an afternoon.
3. **Five runs an arm**, once 1 and 2 hold.
