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
| hint kinds proved by a thesis channel          | 12       |
| edge kinds the pipeline asks for               | 8 of 8   |
| `src/` files unreachable from the plugin entry | 0        |
| tests                                          | 287      |

Twelve channels pass: `retext`, `padding`, `gap`, `font size`, `fill`, `control`, `flow`, `reflow`,
`paint`, `align`, `media`, `bleed`. Each is a design node stating a property, a deviation, and two
assertions — the finding moves to `violated` at the moved node, and nothing moves outside its
subtree.

## The kinds that emit without proof, and what each one actually needs

These are the connection work. None of them is a deletion candidate.

### `bleed` — proved, on `figma-tagged-nodes` at `/chal1-figma`

The channel holds. `408:1199` ("Group 95") states its top edge 4px past the frame `408:1198`
clips; the page lays that edge out at `106,-4 1227x851`, the baseline reads **honoured**, and a
24px tuck of that one box reads **violated**, with nothing moving outside its subtree.

Landing it took two reader defects, both found by measuring this page rather than by reading the
bleed code:

1. **A design node has one pairing and the reader kept whichever edge came last.** The cover stage
   completes the assignment into an edge cover, so a design node ends up with one anchor edge
   (`cover.level === COVER_ANCHOR`, decided by vote) plus one carried edge per page node absorbed
   onto it (`cover.level === COVER_JOINED`, `reason.by === 'carried'`). `readHints` built its
   partner map with `new Map(edges.flatMap(...))`, so the last edge in the array won. On
   `/chal1-figma` twelve design nodes have several partners and eight of them answered a carried
   edge; `408:1199` answered page `9` (`0,0 1440x1104`) instead of the box it was voted onto at a
   confidence of 0.9983 and a margin of 0.4964. Every box-reading hint — bleed, align, fill, media
   — was read against the wrong node. The partner is now the anchor, through `readPagePartners`.

2. **A "smallest gap" was the smallest signed distance, so an overlap was reported as a gap.** An
   implied group holds each row item beside the contents of that item, and sometimes an implied
   layer coincident with one of them, so `readSmallestGap` over its children answered -350 rather
   than the 30px the group states. The stated tree then compared the design's -350 against the
   page's -577 and called the 227px difference a departure — reported with `observed: null`,
   because the recorded page declares no `column-gap` at all. Three such groups departed on every
   undeviated run of this page. A gap is now read among the children the axis actually separates
   and is **unread** where none is; the design side reads the gap the design states first, and a
   gap unread on either side emits no stated entry rather than a zero.

What this page still cannot prove is written into `RUN_GAPS`: its footer lays three boxes of
`0,4582 1440x268` out as siblings of one grid, and the vote between them moves under a tuck of 4,
8, 12 or 40px while 14 through 36 leaves it alone. The tuck is 24px for that reason. A page whose
deviation does break such a tie still cannot host this channel, which is what `/chal1-figma4` does
with its three 300x1200 sidebar boxes.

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

## What "good enough to act on" means, measured

Added after the first graded measurement, so the bar is written down rather than argued each time.

The tool is scored by running it against `apps/examples/design-playground`, whose pages were built from
the Shadcn Space kit's own frames and whose builder wrote down, in advance, the departures it had to
infer rather than read. That list is the prediction; the run is the grade.

Measured on 2026-12-22, across four route and width pairs:

|                                                         | then                | the bar                              |
| ------------------------------------------------------- | ------------------- | ------------------------------------ |
| predicted departures named usefully                     | **2 of 6**          | 5 of 6                               |
| findings that are false                                 | **27 of 115**, 23%  | under 5%                             |
| findings naming a component file rather than a DOM node | 66 on the real pair | stays                                |
| pixel comparisons carrying information                  | **none**            | every comparison or a stated refusal |

A false finding costs more than a miss, because it teaches a reader to stop reading. That is why the
false rate, not the hit rate, is the number that decides whether this is usable.

The open question those numbers do not yet answer: whether 27 false findings is a tuning problem or a
modelling one. If a weight or a floor moves them, the knob loop settles it in an afternoon. If the
readers are asking questions a real design cannot answer, that is a different and larger piece of work.
The next measurement distinguishes them, which is why it outranks new capabilities.
