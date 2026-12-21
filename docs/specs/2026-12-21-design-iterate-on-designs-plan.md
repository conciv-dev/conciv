# Getting to where we iterate on designs, not on code

The goal, stated so we can tell when we are there: **change a knob — a strategy, a weight, a tolerance — re-run one
design against one page, read the answer, and judge whether it got better.** No wiring, no seams, no audit. The
thing being worked on is the algorithm; the plumbing is finished and stays out of the way.

Everything below is scored against that sentence. Anything that does not move us toward it is not on this list,
however worthwhile it looks.

## Where we actually are

The thesis holds on the recorded corpus: an unchanged page departs nowhere, and each of a retext, a padding, a gap,
a font size and a fill reports `violated` at the node that moved with nothing outside its subtree. That is a real
result and it replays in 700ms with no browser and no Figma, because the corpus records the pipeline's inputs. So
coarse-grained replay already works.

Real end-to-end runs happened on 2026-12-20 — a real Figma design read through the desktop door, the browser source
working, the hint channels proven against the real `shadcn-start` page. **Nothing real has run since**, and what has
landed since is six lanes, four audit lanes, the pixel pass and the shot cache.

## The four things between here and the goal

Established by walking the code on 2026-12-21, not by guessing.

### 1. There is no way to run one pair and read the answer

`formatRun` already prints a good record: the verdict, the four strategy slots in play, the tolerances in play,
solve counts, hint counts per kind, and every finding. The output side is close to right. What is missing:

- [ ] It only lives inside a test. `design-thesis.it.test.ts` hardcodes a route and a design and then asserts.
      There is no "run this pair and print, do not judge".
- [ ] It can only run the corpus. `runIn` wires `corpusSettleServices`; it cannot be pointed at a real design.
- [ ] The knobs are not settable from outside. The plugin reads strategies and tolerances from `ctx.options`; the
      harness does not take them, so changing a strategy today means editing code — the exact thing to stop doing.
- [ ] A finding reads as keys, not words: `finding 0:13/25 flow: advisory:unstated`. Judging an answer means
      knowing that `0:13` is "the Pro plan price". This is item 4 appearing inside item 1, and it is the one that
      decides whether a loop gets used or abandoned.

### 2. There is no score

Without one number per run, an algorithm change cannot be called better or worse across a set of pairs. The bench
has `Report`, `Contest` and `PageScore`, which may already be this, built and unexercised.

- [ ] Find out whether the bench's scoring is the thing, and if so run it; if not, say what one number should be.

### 3. The fixtures are recordings, not designs

To test designs you need real design/page pairs that replay.

- [x] A cheap Figma door — the shot cache keys a picture on a digest of the raw subtree, so an unchanged node
      costs nothing after the first fetch.
- [ ] A way to record a real design/page pair into the corpus, so a real case becomes a replayable fixture.

### 4. The answer is split across fields at different altitudes

`hints`, `deltas`, `findings`, `places`, `pixels` — five shapes for "what is wrong and where". A reader assembles
it themselves.

- [ ] One answer at one altitude, naming the component rather than a DOM key where a component is known.
- [ ] `places` and the `place` hint kind are two vocabularies for the same thing; one goes. (lane `dxplacedupe`)

## What "the thesis holds" currently means, and the rule that follows

The thesis deviates five channels — retext, padding, gap, font size, fill — listed as `CHANNELS` in
`test/utils/design-run.ts`. The vocabulary declares eighteen hint kinds. So the thesis proves five eighteenths of
what this plugin can say, and every kind with no emitter is a channel the thesis cannot test at all, because there
is nothing to deviate.

The inventory above and the thesis are therefore the same list seen from two sides. The vocabulary cannot be
widened without emitters, and an emitter cannot be trusted without a channel that deviates it.

**A lane that adds a hint kind adds its thesis channel in the same commit.** A channel is a design node in the
corpus target that states the property, a deviation that changes it on the page side, and the two assertions every
other channel gets: the finding moves to `violated` at the node that moved, and nothing moves outside that node's
subtree. Where the corpus target states no such property, the lane says which page would need re-recording rather
than inventing one.

Without that rule the vocabulary grows and the proof stays at five, which is how this plugin accumulated eight
declared kinds that nobody ever deviated.

## The inventory of what is declared and not built

Counted on 2026-12-21 by walking the code. This is capability that is specced, typed or half-built and does not
run. It is kept apart from the path above because the path says what order to work in and this says what the work
is. Each line is the same shape: something declares it, and nothing asks for it.

### Hint kinds — 8 of 18 have no emitter

`HintSchema` declares 18. Ten are emitted by `hint-reader.ts`. A kind with no emitter typechecks, passes every
test and reports nothing, which reads exactly like "this page has no such problem".

- [ ] `stroke`, `effect` — in flight (`dxstroke`). These two also affect rendered pixels.
- [ ] `place` — not a missing reader but a second vocabulary for what `places` already answers; in flight
      (`dxplacedupe`) to be removed rather than implemented.
- [ ] `bleed` — unassigned
- [ ] `control` — unassigned
- [ ] `media` — unassigned
- [ ] `painted-by` — unassigned
- [ ] `setup` — unassigned

### Edge kinds — 2 of 8 have no producer

- [x] `fom-dom` (settle), `fom-com` (components), `com-dom` and `com-src` (stamps), `fom-fom` and `dom-dom`
      (canonical units and wrappers, minted with the kind as an argument).
      Diagnosed 2026-12-21: nothing is broken. `runPairing` is called exactly once in the product, at
      `src/pairing/settle.ts:295`, with `kind: 'fom-dom'`; every other call site is a test. The dispatcher in
      `src/pairing/pair.ts` handles eight kinds and one caller asks for one. Both missing inputs are already built and
      sitting unused for pairing: the SRC tree at `settle.ts:106`, built only to write `objects` rows, and
      `first.cssom`, used only for appearance and styles.

Both kinds are needed and neither is deleted — the maintainer withdrew the produce-or-delete framing:

- [ ] `fom-src` — a design node to a component DEFINITION. The composition of `fom-com` and `com-src` only
      reaches a definition that has an instance on the page, so it cannot answer the case this product exists
      for: a design node naming a component the page has not built yet. Only the direct edge carries that.
- [ ] `dom-cssom` — the attribution of a painted pixel to the rule that painted it, which `appearance` cannot
      be, being the computed result. It is also the prerequisite for the `painted-by` hint kind.

### Research shortlist, §1.1–§1.11

- [x] §1.5 translation voting, §1.6 affine wrapper costs, §1.8 edge cover — landed 2026-12-21.
- [ ] §1.6 PRANK
- [ ] §1.8 HOG levels

### Store

- [ ] `checkouts` table — specced in full, unbuilt.
- [ ] Retention for `ballots`, `observations` and `designs` — specced, unbuilt; follows `dxassets` because it
      shares the sweep.
- [ ] Object-id re-derivation per model: `fom` by design, `dom` and `com` by route. `src` is done.

### Thesis caveats still open

- [ ] The `relation` amount is uncovered: no channel deviates one, so nothing observes whether a relation amount
      reports a departure. Gap and padding amounts are now scored by length, and only a relation still reaches
      grouping.
- [ ] Font size pairs to page key 6, a marked-up fragment of the text run the design states, so a finding there
      reads the size the fragment inherits rather than the size the whole run renders.
- [x] Locality for gap and fill was vacuous when the thesis was first proved; gap is now 17 of 51 page nodes and
      padding 9, where gap was 39.

### Testing

- [ ] The image pass has no end-to-end test, because no test-reachable door can produce a design picture.
      `dxshoot` unblocks this by giving the corpus one.
- [ ] 33 exports are reachable from a test and from nothing else, against the repo's own rule that a test reaches
      the product through the rpc, the plugin API or the config.

## In flight

Five lanes, dispatched 2026-12-21, each owning named files so they cannot collide:

- [ ] `dxassets` — assets named by the run that made them, swept by reachability with a grace period, byte ceiling,
      `design_query from: 'assets'`. Also fixes the swallowed store errors the shot cache shipped.
- [ ] `dxshoot` — `shoot` onto `DesignSource` so every door can picture, not only REST. **Gives the corpus a
      picture**, which is what finally lets the image pass have an end-to-end test.
- [ ] `dxstroke` — borders, shadows and opacity, which the whole plugin is currently blind to.
- [ ] `dxplacedupe` — one vocabulary for where a thing lives in source.
- [ ] `dxhintgate` — a declared hint kind with no emitter fails the suite instead of reporting nothing.

## Next, in order, once those land

- [ ] **The live run.** Dev server, `/pricing`, the real Figma mobile design, then `design_get` → `design_check` →
      `design_query` → `design_components`, and read the findings. Not "it ran" — are they right, in the right
      place, and would they tell you what to fix. This is the item that keeps sliding and the only one that cannot
      be delegated.
- [ ] Rerun the thesis against real designs and components rather than the corpus.
- [ ] The non-asset half of retention: `ballots`, `observations`, `designs` swept per the spec. Shares the sweep
      machinery with `dxassets`, so it follows rather than runs beside it.
- [ ] `checkouts` table, specced and unbuilt.
- [ ] Object-id re-derivation per model: `fom` by design, `dom`/`com` by route, `src` done.
- [ ] Whole-PR review of #1590.

## Parked, deliberately, with the reason

- **Stage-level replay.** Every pipeline stage as a pure `Machine<In, Out>` replayable from the store, so a bad
  finding can be bisected to the stage that caused it instead of read out of logs. The design intended this — the
  eleven empty `*-machine.ts` contracts deleted on 2026-12-21 were exactly these stages — and the implementations
  went into Effect services instead. The intermediates are already stored (`edges`, `ballots`, `observations`), so
  the inputs are largely reconstructible and nobody wrote the reconstruction. Worth a wide swarm, overnight, once
  the goal above is reached. Start with one stage and see whether bisection actually gets faster before converting
  the rest.
- **A plugin panel** showing page, design and difference beside the findings. Right home for this eventually; the
  thing being iterated on until then is the algorithm, not the view. Queries first.
- **The behaviour-test overhaul.** Now backed by a list rather than a suspicion: 33 exports reachable from a test
  and from nothing else, against the repo's own rule.
- **Node-level change detection for the shot cache.** The render key is the raw Figma subtree, which is safe and
  conservative. Finer would need the stored document diff.

## Rules this work keeps running into, recorded so they stop being re-learned

- A thing that says "unknown" must not be shaped like a thing that says something. It has decided every design
  question on this plugin so far: the empty-hint tier, the `other` component tier, `routes: null` when no route is
  known, `unserved` widths, `unreached` doors, and the `pixels` answer that refuses to report zero differences when
  it took no shot.
- A failure and a miss are different values. `orElseSucceed(() => null)` over a store read makes "no row" and "the
  store is broken" the same answer.
- Import is not exercise. `fallow --production-dead-code` proves a file is reachable; it cannot prove anything asks
  it for anything. `PageShots` was imported, provided and never asked for a month.
- A barrel that re-exports everything is a blindfold, including to the tool built to see through it.
