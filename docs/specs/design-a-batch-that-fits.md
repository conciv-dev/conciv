# A batch that fits

Batching `/v1/images` collapsed 113 round trips into one. It also moved two failure modes into range
of the corpus this product already checks, and the decision here is which of them to design against.

## What was measured

On `OeGlUQ32uOTCQS1uxqMzTL`, against the live API:

**Time is almost all fixed cost.** One cold id is 4823ms; ten are 4745ms, inside the noise of one. So
roughly **4.7 seconds of the 10-second budget is spent before a single node renders**, and the
marginal cost over the flat part is about **27ms per id**. Warm is a different machine entirely — 212
ids in 704ms, less than one cold id — and the same 122-id call measured 8193, 7796, 4473, 1003 and
921ms across one session. **A 9x spread on identical input.**

**The deadline breach is already reachable.** 180 ids cold took **10225ms**, over the 10s deadline.
212 took 17137ms. `/pricing-02` and `/pricing-01` are 113 and 99 visible boxed nodes, so a region
spanning both is 212 — a call that now fails where before it was merely slow.

**`/v1/images` caps the request, and it is a URL-length cap, not an id cap.** Bisected: 510 ids at
8154 URL bytes answer 200; 515 ids at 8234 bytes answer **414**, from the CDN in 15–22ms as HTML,
before Figma sees the call. The limit is **8192 bytes of request URI**. Figma itself never complained
— `err` was null and every id rendered at 510.

So the id budget depends on id **shape**. Fixed URL cost is 78 bytes, leaving 8114. A plain
`NNNN:NNNN` id costs 12.4 bytes encoded with its comma; an instance sub-node id like
`I2540:7864;2570:1443;2425:4194` costs 28.3 (the `;` encodes to `%3B`), the longest 40. That is **655
ids if all plain and 286 if all instance** — a 2.3x spread — and real frames mix them.

**And a 414 today loses everything.** `answered` checks the status before parsing, so it becomes a
typed `SOURCE_UNREACHABLE`, and the resolver completes **every** entry in the batch with it. One
oversized batch loses every node in it.

## The decision: chunk, and chunk on bytes

The alternative was a deadline that scales with the batch — something near `5s + 50ms × ids` would
hold at 212. It is rejected: it does nothing about the 8192-byte cap, so a large enough region still
dies on a 414, and it sets a budget against a 9x variance, which is not a budget.

**The door chunks.** Each chunk is bounded by **both** limits, whichever bites first:

- **Encoded URL bytes**, well under 8192 — the ids are measured as they will be sent, not counted.
  A ceiling in ids alone is wrong by 2.3x between a frame of plain ids and one of instance ids.
- **Id count**, for the time budget, low enough that a cold chunk sits inside the existing deadline
  with real headroom. 180 ids was already 10.2s cold.

Chunks run concurrently, so this is `N / ceiling` calls rather than `N`, and the single-call property
is traded for a bound that holds. `RENDER_DEADLINE` is not touched: it goes back to bounding one
call, which is what it was written for.

**A chunk that fails does not fail its siblings.** The resolver completes the entries of the chunk
that failed and no others. One region of a frame going unrendered is a fact about those nodes; it is
not a fact about the rest, and today's behaviour states it as one.

## How to know it worked

- A region spanning both pricing frames — 212 ids — renders, cold, without a timeout and without a 414.
- The byte ceiling is derived from the ids being sent, so a frame of instance sub-node ids chunks
  into more calls than a frame of plain ids of the same count, and neither meets the cap.
- A deliberately failed chunk leaves its siblings' nodes rendered, each entry carrying its own
  outcome.
- `RENDER_DEADLINE` is still 10 seconds.

## Not in this

- The cold fixed cost of ~4.7s is Figma's, not ours. Nothing here tries to beat it.
- The 9x warm/cold variance is not smoothed, retried or averaged. A call is slow or it is not.
- `SHOT_SCALE` stays 1. Choosing a scale that clears the fractions is the crop-one-render question
  (`design-one-render.md`), not this one.
