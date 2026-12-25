# The baseline framing keeps its thin mode

Measured 2026-12-25, against the 47 pairing runs the store held. **Nothing was changed.** This exists
so the next person who notices the asymmetry does not re-derive it.

## The thing that looks wrong

`votedOffset` refuses a vote that does not clear a floor and a share of its voters. `modalOffset`
refuses nothing: any non-empty mode takes, however thin.

```ts
export const modalOffset: Framing = (input) => {
  const {mode, ...counted} = countVote(input)
  if (counted.voted === NO_VOTES) return {...counted, shift: input.from, took: false, unvoted: 'no-deltas'}
  return {...counted, shift: readMean(mode), took: true, unvoted: null}
}
export const KEPT_FRAMING: Framing = modalOffset
```

`modalOffset` is the default `before` stage of the shipped nearness composition, so the overlay
refuses a weak vote and the pairing scorer does not. That asymmetry is real. It is also correct.

## Why it is correct

Refusing is only an improvement if what you refuse _to_ is better. In the scorer path `fitTermsWith`
passes `from: NO_SHIFT`, so refusing the vote asserts that the design and the page share an origin.
On real pages they often do not.

Frame error summed over the 30 runs a bar would have refused:

| frame                                         | total error over 30 runs |
| --------------------------------------------- | ------------------------ |
| the thin mode, which ships                    | **3514 px**              |
| `NO_SHIFT`, which `votedOffset` falls back to | **4411 px**              |

The mode is closer on **29 of 30** runs. Runs 5 and 6 sit 70 px apart and a mode of 10 deltas out of
58 finds that offset exactly; a bar would throw it away and frame at zero.

The obvious better fallback is not better either. The median of all deltas totals 3363 px against the
mode's 3514 px over those runs — a 4% difference that is noise, and a coin flip per run (median
closer on 11, mode on 12, tied on 7). There is no fallback on the table that beats a thin mode
consistently, so there is nothing worth registering.

Composing the two does nothing: `foldFraming` keeps an earlier stage's shift when a later one
declines, so `modal>voted` frames identically to `modal` alone. The bar would change no pixel.
`translation-voting.unit.test.ts` asserts that deliberately.

## A claim that turned out to be false

An earlier lane reasoned that a bad frame is self-limiting because the fitted weights would notice.
They do not. `readWeights` takes `max(0, log(agreement / chance))` and `chance` is drawn under the
_same_ shift, so a bad frame drops agreement and chance together and the ratio survives.

Recovered per run by recomputing `raw.geometry` from the stored boxes and dividing the stored
`ballots.terms.geometry` by it; constant across every ballot to within 1e-14 on 39 of 46 runs, which
both gives the weight and proves the reconstructed shift is the one the run really used.

| run                   | frame error vs the pairs it chose | geometry weight |
| --------------------- | --------------------------------- | --------------- |
| 29–34                 | 0 px                              | 3.11–3.13       |
| 9, 13, 14, 17, 19, 22 | 0 px                              | 2.75            |
| 23, 25, 27, 28        | 353 px                            | 2.70–2.71       |
| 24                    | 378 px                            | 2.91            |

So "degraded, not corrupted" holds for the values, but not for the reason it was given.

## Also measured

`voted-centre-offset` is registered and **has never been selected**. All 47 stored runs read
`modal-centre-offset>normalized-gaussian-wasserstein`.

Only one caller frames at all: the shipped pairing scorer, through `fitTermsWith`, reached only by
the `fom-dom` kind. `fom-src` goes to the naming matchers, which hold no scorer, and `src` nodes have
no `Placement` at all.

## The one run that argues the other way

Run 15: 3067 placed nodes, nearness scale 24 px, a mode of 8 deltas out of 1848 on 231 voters (3.5%),
framed 1481 px from the origin and 967 px from the truth — 40 scale-units out, which drives
`exp(-wasserstein/scale)` to zero for every pair on the page. It is the only run whose geometry weight
collapses, to 1.70 against a 2.7–3.1 norm, and it matched 844 of 2834 pairs.

One run in 47, on the largest page in the store. What it argues for is a guard at the very bottom of
the share range — refuse below roughly 5% of voters and fall back to something robust — and that
needs the robust fallback found first, which this measurement did not find. Do not add the guard
without it.

## If you are about to change this

The baseline's registry entry promises a framing that takes the mode however thin, and every stored
pairing was made under it. Changing what the baseline means changes what every stored pairing is.
Register a new framing instead, and only after measuring that its fallback beats a thin mode.
