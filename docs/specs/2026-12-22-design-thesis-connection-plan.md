# Connecting the thesis: what is written, what is proved, and what each gap needs

The branch is `feat/design-experimental-skeleton` at `4cf9c96dab`. Everything below is measured
against that commit, not estimated.

## The rule this plan is written under

Nothing written is deleted. In this plugin "unused" has nearly always meant **unwired**, and the
fix is to connect it, not to remove it. No object model, no layer, no edge kind, no registered
strategy is removed. Where a symbol is exported more widely than it is used, the export surface is
narrowed; the code stays and keeps working.

Three things follow from that, and they are the whole plan:

1. A reader that emits a hint nothing can score is not finished. The verdict machine must learn it.
2. A capability without a falsifiable channel is not proved, and a channel that cannot fail is
   worse than none. Where a channel is genuinely impossible, the reason is written down here rather
   than left as a silent gap.
3. The signals are joined, never reduced. A hint is what the design states, a delta is the verdict,
   a place is where it lives in source, `pixels` is the coarse check, ballots are why the pairing
   chose what it chose. All five stay.

## Where the thesis actually stands

|                                                | count    |
| ---------------------------------------------- | -------- |
| hint kinds declared and emitting               | 17 of 17 |
| hint kinds proved by a thesis channel          | 11       |
| edge kinds the pipeline asks for               | 8 of 8   |
| `src/` files unreachable from the plugin entry | 0        |
| tests                                          | 282      |

Eleven channels pass: `retext`, `padding`, `gap`, `font size`, `fill`, `control`, `flow`, `reflow`,
`paint`, `align`, `media`. Each is a design node stating a property, a deviation, and two
assertions — the finding moves to `violated` at the moved node, and nothing moves outside its
subtree.

## The six kinds that emit without proof, and what each one actually needs

These are the connection work. None of them is a deletion candidate.

### `bleed` — a channel exists but fails its second assertion

In flight on lane `dxbleed3`, branched from `dc235a94e1` so the two reader commits carry forward.
Ruled out already: the branch's `framing` and keys/parents build are byte-identical to the base, so
the hint does not arrive by a difference there. The live lead is that `/chal1-figma4` has a
three-way tie — keys 2, 3 and 4 are all 300x1200 at the origin — and the deviation breaks the tie,
so the finding moves by a **pairing flip**, not a bleed defect. The channel needs a host page whose
pairing does not flip under its own deviation.

### `stroke` and `effect` — the readers emit, and the verdict machine cannot score them

This is the clearest case of written-but-not-in-use on the branch. `FomNode` carries `stroke`,
`effects` and `opacity`; `readAppearance` scores border, shadow and opacity; the hints emit. But
`delta-machine` learned neither kind, so both arrive **advisory** and nothing acts on them. They
were proved on `figma4-tagged-nodes` through the escape tier alone, which is not the same as being
scored.

What it needs: `delta-machine` and the stated tree learn `stroke` and `effect`, so a stroke or a
shadow the page departs from produces a verdict rather than an advisory, with a channel on
`/tag2-figma4-3` where the corpus already carries 36 stroked nodes with area and 18 effects
including a placed drop shadow. No re-recording needed.

### `painted-by` — reshaped, never proved

`painted-by` was reshaped to target+design so `deltaMachine` could score it. Nothing proves that it
does. It needs a channel on a corpus design that states a paint source, with a deviation that moves
the verdict at the painted node and nowhere else.

### `setup` — cannot host a node-level channel, and that is a fact to write down, not a gap to hide

`setup` emits key and page facts; it names no node. Every channel asserts at a node, so `setup`
cannot host one in the current shape. This is not a defect and it is not a deletion candidate: the
honest answer is a run-level assertion that `setup` states what the run actually read, proved by a
run whose setup differs. Until that is written, this document is where the reason lives.

### `escape` — real, but every case it states is currently stated better by another kind

`escape` exists so a value no token names can still be reported. Measured on the corpus, every
escape it emits is duplicated by `gap`, `font size` or `fill`. It needs a case only `escape` can
state — a property the vocabulary has no tier for — recorded into the corpus as a fixture, and a
channel on that. The reader stays either way: on a real project, where the token vocabulary is
narrower than the corpus suggests, `escape` is the tier that keeps the answer honest.

## The live blockers, which gate everything above

Nothing on this list is proved against a real project until these are green. All five are filed and
four are in flight.

| issue      | what                                                                                      | lane       |
| ---------- | ----------------------------------------------------------------------------------------- | ---------- |
| CONCIV-231 | one Tailwind bracket utility makes `design_get` die on its own output                     | `dxtoken`  |
| CONCIV-233 | a page with enough width intervals exceeds the 16MB socket, engine closes it with `1009`  | `dxsocket` |
| CONCIV-230 | the `text` slot defaults to `blind`, so a baseline emits eight false findings             | `dxtext`   |
| CONCIV-232 | the pixel pass refuses any comparison where heights differ                                | `dxpixel`  |
| CONCIV-234 | desktop Dev Mode serves a stale, poorer design silently; a cached design is never re-read | not yet    |

## Sequence

**Wave 1, running.** The four live blockers plus `dxbleed3`, with a Codex review of the hand-written
fom-src merge. Ceiling is five or six concurrent, set by how much diff can be read properly, not by
what the machine can run.

**Wave 2, the connection wave.** `stroke` and `effect` scored by `delta-machine` with channels on
`figma4`; `painted-by` channel; `escape` given a case only it can state; `setup` given its run-level
assertion. Target: 17 of 17 kinds proved, or a written reason here for each one that cannot be.

**Wave 3, the loop itself.** This is what the whole project is for:

- One command that runs a pair and **prints** rather than asserts, taking its knobs from a config
  file. The bench already has an entry point; this is the reading end of it.
- One **score** per run, as a ranking key over the signals rather than a replacement for them. With
  eleven channels across fifty-odd nodes nobody can read the output and say whether a weight change
  helped. The bench's `Report`/`Contest`/`PageScore` may already be this, built and unexercised —
  check before building.
- **The answer joined, not reduced.** The five signals arrive as parallel arrays keyed differently,
  so a reader joins them by hand. One entry per departure should carry its hint, verdict, place and
  pixel evidence together, with the ballots reachable behind it. This is the item that decides
  whether the loop gets used or abandoned.

**Parked, with the reason, so it is not rediscovered as an idea.** Stage-level replay as pure
`Machine<In, Out>` per stage — worth a wide swarm only once wave 3 lands. A plugin panel — queries
first, the algorithm is what is being iterated on. The behaviour-test overhaul.

## What "connected" means for a lane, so it is never ambiguous again

Every brief carries this, and a lane is not done until all three hold:

- **Wired**: the call chain runs from `src/plugin.ts` to the change, through the path `design_get`
  and `design_check` actually take. Not reachable — _asked for_.
- **Exercised**: reverting the change turns a test red. `fallow --production-dead-code` proves a
  file is reachable; it cannot prove anything asks it for anything. `PageShots` was imported,
  provided and never asked for a month.
- **No orphans**: nothing is added that no default path selects or asks for by name.
