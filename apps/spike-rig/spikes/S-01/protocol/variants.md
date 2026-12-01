# Grouping prompts into Variants

## The shape

The corpus holds 60 prompts. They are grouped into 6 Variants of 10 sequential turns. A Variant is one end user's
running session of requests, so its prompts are always run in turn order, each from the head the previous turn left
(kept or restored, as the turn log defines).

12 Sites and 6 Variants only fit together if each Variant covers two Sites. Each Variant therefore takes **two Sites of
the same roster category**: turns 1 to 5 are about the first Site, turns 6 to 10 about the second. The default pairing
and order is in `variants-v1.json`:

| Variant | category | first Site (turns 1 to 5) | second Site (turns 6 to 10) |
| ------- | -------- | ------------------------- | --------------------------- |
| v1      | news     | bbc.com                   | theguardian.com             |
| v2      | news     | npr.org                   | apnews.com                  |
| v3      | saas     | plausible.io              | grafana.org                 |
| v4      | saas     | todoist.com               | trello.com                  |
| v5      | commerce | allbirds.com              | colourpop.com               |
| v6      | commerce | nopcommerce.com           | softwaretestingboard.com    |

## Why this design, and what it costs

- The brief fixes both numbers: 12 Sites and 6 Variants of 10. Pairing is the only grouping that keeps both. The
  alternative, 12 Variants of 5 turns, changes the denominators of the (d) and (e) exits and is decision D-B.
- Same category, so the two Sites present similar kinds of regions (a headline list, a table of figures, a product
  grid) and the agent faces one style of request twice, not two unrelated problems.
- Blocks, not interleaving. Switching Site on every turn would measure how the agent copes with an unnatural
  interleave rather than whether it records one session's intent faithfully. A single switch at turn 6 still tests
  whether the Spec stays organised when a second Site arrives.
- The order alternates inside each category (v1 reads bbc first, v2 reads npr first), so the Site that always follows
  five earlier amendments is not always the same one.
- v4 holds both login Sites. If no test accounts are provided, exactly one Variant is held, and the report says so. It
  also means all login-dependent turns sit in a single Variant, which the report must name when it reads a per-category
  result.
- The turn log's `turnIndex` already runs 1 to 10, and `variantId` is free text, so no contract change is needed for
  the grouping itself.

## Turn structure inside a block

Each 5-turn block has the same internal shape, so that every Site gets an equal chance to expose a contradiction:

- turns 1 to 3 of the block ask for new, independent changes;
- the block holds exactly one revision prompt, at block position 4 or 5, that changes or partly undoes an earlier
  request of the same block;
- the remaining block position is a new change that touches an element already changed earlier in the block (a second
  request about a region the Spec already describes), without reversing it.

Revision and same-element prompts are what make the contradiction count in (e) informative: an agent that appends a
sentence instead of replacing an outdated one leaves a contradictory pair in the Variant Spec. A corpus with no such
prompts could pass (e) by accident. Kind quotas are in `prompt-sourcing.md`, and `scripts/corpus-check.ts` enforces them.

## Rebase scoring for a paired Variant (exit item d)

The turn-log contract defines (d) per Variant with one Rebase record. A paired Variant has two Sites, so:

1. After turn 10, the driver runs one Rebase session per Site of the Variant. Each session is given only the final
   Variant Spec and a fresh capture of that one Site. This yields two Rebase records per Variant and pin, with the same
   `variantId` and different `capturePath`.
2. For each Site and each pin the scorer renders the stored snapshot at 1280 by 800 four ways: unmodified twice (in two
   fresh browser contexts), with the original Overlay (the end-of-Variant head), with an empty Overlay (no ops, no css,
   through the same renderer), and with the regenerated Overlay. Ops whose anchors do not resolve on that Site are inert in
   each Overlay render. It records four ratios, all by `@blazediff/core` with
   threshold 0.1 as the turn-log contract fixes, and writes them to the run directory before it reads any verdict:
   - `n`, the noise floor: the two unmodified renders against each other;
   - `u`, diff(original, unmodified);
   - `e`, diff(empty overlay, original);
   - `r`, diff(regenerated, original), the measure the exit item reads.
3. A Site is **vacuous** when the smaller of `u` and `e` is at most 0.02. An empty or wrong regeneration would then score
   `r` of 0.02 or less already, so a low `r` says nothing about Rebase. A Site whose original Overlay barely changes the
   page, or whose ops are inert there, is vacuous. A Variant with a vacuous Site is never a pass for item d: it is
   `UNDECIDED: vacuous`, unless item 5 already fails it.
4. A Site whose `n` is above 0.002 (gate G4 in `capture.md`) cannot be scored: `UNDECIDED: noise`. A Site with no Rebase
   record is `UNDECIDED: missing`.
5. The Variant's verdict, from its two Sites:
   - FAIL if any Site has `r` above 0.02 and a usable `n`. The larger of the two ratios decides, and a failing Site
     decides the Variant whatever the other Site shows;
   - PASS only if both Sites have a record, `n` at most 0.002, a null score above 0.02 and `r` at most 0.02;
   - otherwise `UNDECIDED` with the reasons (`vacuous`, `missing`, `noise`).
6. The pin's exit (d) needs at least 75 % of Variants, which with 6 Variants means at least 5 passes (4 of 6 is 66.7 %).
   It is PASS at 5 or more passes, FAIL when the passes plus the undecided Variants cannot reach 5 (two failing Variants
   are enough), and otherwise `UNDECIDED` with the union of the reasons. A pin with a Variant that did not run has no
   verdict: `UNDECIDED: variant held` (`exclusions.md`, section 6).
   A Variant with no record for either Site counts as one that did not run, so it is held and reads `UNDECIDED`, never
   `FAIL`, even when other Variants already fail.

The report lists `n`, `u`, `e` and `r` for every Site and pin, so a reader can see how far each null score was from
the 0.02 limit. `scripts/rebase-check.ts` applies items 3 to 6 to a measurements file
(`node apps/spike-rig/scripts/rebase-check.ts [--variants <path>] <measurements.json>`, exit 0 all pins
PASS, 1 any FAIL, 2 otherwise undecided) and is the reference the scorer must agree with.

## Contradiction counting for a paired Variant (exit item e)

Raters read the whole final Variant Spec, both Sites together, and count contradictory pairs once for the Variant
(`rater-instructions.md`). Sentences about different Sites cannot contradict each other unless they claim something
about the same element on a page both Sites share, which the pairing does not allow.
