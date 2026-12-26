# A gap and a doubt are different answers

`design_get.unpaired` is read as _the page built no partner for this design node_. A reader acts on
it by going to build the thing. Today it answers two facts that share a word, and one of them sends
that reader to build something that already exists.

## What it actually holds

`readUnpaired` (`src/tools/standings.ts:6`) is `const UNPAIRED = ['orphan', 'lost']`, and neither
state means what the word claims:

- **`orphan`** — the solve considered the node and refused every candidate, with the ballots it cast
  still on the standing. That is _no partner could be settled_. The page may well build one.
- **`lost`** — the node **had** a pair and the pairing retired it. The standing still names the page
  node it was on. "The page built no partner" is self-contradictory for a node whose former partner
  is written down beside it.

The fact the word claims is computed, correctly, somewhere else and never reaches the answer:
`unbuiltLeftovers` in `pairing/cover.ts`, logged as _"design left a design node out of the edge cover
because the page renders nothing it states"_.

And it gets worse with time: a `lost` standing is dropped once `missing > band.retire` (2 on these
runs), so a node that keeps failing to pair is reported as a gap that does not exist for three runs
and then **reported as nothing at all**.

## The shape

`unpaired` narrows to what it claims, and the answer gains a sibling.

| field       | what is in it                                                                             | read from                                                                                                 |
| ----------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `unpaired`  | design nodes the page renders nothing for                                                 | `unbuiltLeftovers`, which already computes exactly this                                                   |
| `unsettled` | design nodes the page builds something for and the pairing could not decide which element | `orphan` standings with the ballots they already carry, plus `lost` ones whose retirement has not expired |

Two fields. No new edge kind, no new model, no new layer. `readRunScored.unpaired` splits the same
way, so the run row stops conflating them either.

An `unsettled` entry carries its ballots, because the reader's next question is always _what did it
consider_ — and for an orphan the answer is already on the standing.

## The name

`unsettled` is the one I want: the pairing did not settle, which is what happened. `undecided` and
`unresolved` read as well. What matters is that _the page never built it_ and _I could not tell which
element it is_ stop sharing a field.

## How to know it worked

- A node the page builds never appears under `unpaired`, at any revision, however its pairing went.
- A node the page genuinely does not build appears under `unpaired` and keeps appearing — the
  retirement that silences a `lost` standing must not silence a real gap.
- A node whose pairing failed appears under `unsettled` with the candidates it weighed.

## Why now

Three rounds of the ancestry constraint turned on this word. Round one unpaired two labels the page
builds, and `unpaired: 2` was the reason the work did not merge. Round two absorbed them and the
field went empty, which made the problem invisible again rather than fixed. The next change that
leaves a node unsettled will hit it again.
