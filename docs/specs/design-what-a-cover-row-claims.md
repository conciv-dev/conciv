# What a cover row claims

A pair the edge cover made states two numbers a reader acts on — `confidence` and `margin` — and one
of them currently cannot mean what it says.

## The defect

`joinedEdge` mints `margin` as `readMargin({best, second})`, where `second` is the runner-up among
the candidates that are **carriable and seated**. That set is filtered before the margin is taken.

On `/pricing-02`, `Frame 199` pairs to the card row at **margin 1**. The 1 is `1 − 0 / best`: the
ancestry constraint had already refused its runner-up, so `second` fell to zero. Nothing about the
evidence says this pair is unrivalled. The filter removed the rival.

A margin of 1 is the strongest claim this product can make about a pair, and it is being minted by
the absence of competitors rather than by the distance to them. **A margin cannot tell _nothing else
came close_ from _nothing else was allowed to run_, and those are opposite facts.**

Downstream this is not cosmetic. `stands` reads the margin: a margin that separated nothing raises
the `covered` doubt and caps a reading at `advisory`; a margin of 1 does not. So a filtered-out rival
silently promotes a reading from advisory to violated — which is exactly how one `/pricing-02`
departure appeared with nothing about its node having changed.

## What is already right

`absorbedInto` states **`margin: 0`** rather than inheriting one, on the grounds that no candidate
separated the node because there was none, and a structural fallback must not read as a decisive win.
That is the correct instinct and it is the model for the fix.

Its `confidence` is also right: the anchor's own, which is the bound this codebase already uses for a
carried claim — "bounded by the weakest hop it passed through".

## The shape

A margin is taken over the candidates the **evidence** left, never over the candidates a constraint
removed. Concretely, one of:

- **`second` is read before the constraint filters.** The runner-up is a fact about the scoring; a
  refusal is a fact about what may be accepted. A pair that beat its rival by a hair and then had the
  rival disqualified still beat it by a hair.
- **Or the row says it could not take one.** Where every rival was refused rather than outscored, the
  margin is not 1 and is not 0 — it is absent, and a reader that needs a margin says so instead of
  reading a number that was never measured.

The first is simpler and keeps the number meaningful. The second is honest where the first cannot be
computed. Either beats minting 1.

**A margin must never be computed over a set a constraint pruned.** That is the rule; where it cannot
be honoured, the row carries no margin rather than a flattering one.

## How to know it worked

- `Frame 199` keeps its pair and no longer claims margin 1.
- The `/pricing-02` `escape` departure at `2577:3688` returns to `advisory`, which is what it was
  before a filtered margin uncapped it.
- No reading anywhere gains a verdict it did not have.

## Not in this

- `confidence` is not in question. The anchor's own confidence is the right bound.
- The ancestry constraint stays exactly as merged at `d141b37954`. This is about what the surviving
  row then claims, not about which rows survive.
