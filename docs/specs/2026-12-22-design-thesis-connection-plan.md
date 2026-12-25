# Connecting the thesis: what is written, what is proved, and what each gap needs

The branch is `feat/design-experimental-skeleton`, written first at `4cf9c96dab` and brought up to
`60e7ff09e3` where the three kinds below were proved. Everything below is measured against the
commit the section names, not estimated.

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
| hint kinds proved by a thesis channel          | 15 of 17 |
| hint kinds proved at all                       | 17 of 17 |
| edge kinds the pipeline asks for               | 8 of 8   |
| `src/` files unreachable from the plugin entry | 0        |
| tests                                          | 330      |
| graded: findings judged real, still reported   | 83 of 85 |
| graded: findings judged false, still reported  | 18 of 27 |
| departures naming a component file, real pair  | 66       |

Fifteen channels pass: `retext`, `padding`, `gap`, `font size`, `fill`, `control`, `flow`, `reflow`,
`paint`, `align`, `media`, `bleed`, `stroke`, `effect`, `painted-by`. Each is a design node stating a
property, a deviation, and two assertions — the finding at the node that moved moved to the verdict
the channel asks for, and nothing moved outside its subtree. Fourteen of the fifteen ask for
`violated`; `painted-by` asks for `advisory`, for the measured reason below. `escape` is the
sixteenth kind, covered by every channel whose departure resolves through the escape tier and proved
in its own right by the suspect case below. `setup` names no node and is proved by a run-level case
rather than a channel.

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

### `painted-by` — proved, on `figma4-tagged-nodes` at `/chal1-figma4`, and its verdict has a ceiling

The channel holds. Design `54:8749` ("Companies/Google") states the flat paint `#ffffff`; the page
node it pairs to, dom `209`, declares `rgba(0, 0, 0, 0)`, and so does every one of its seven
ancestors up to dom `1`, so the paint it shows is the frame's, eight levels above. Declaring
`rgb(8, 16, 40)` — the colour that frame already paints — on dom `208`, its page parent, moves the
painter to dom `208` at one level, and the finding at dom `209` moves with it.

**The verdict cannot move, and that is a property of the reader, measured rather than assumed.**
`readPaintedBy` emits only where `readOwnPaint` of the page node answers `transparent`, and
`scorePaintedBy` reads `readOwnPaint` of that same node. Within one measurement the emit condition
fixes the answer the scorer reads, so the `honoured` branch is unreachable and `violated` is not in
`scorePaintedBy`'s outcome set at all: every painted-by finding is `advisory`. That is correct
behaviour and not a defect — the hint exists to give the silence its own shape, saying that the
design states a fill here, the node paints nothing of its own, and the colour arrives from `layer`
levels above. The only way `honoured` is ever reached is a node transparent at one width and painted
at another, which needs more than one observation and which this harness, holding one, cannot stage.

So the channel asks for `advisory` rather than `violated`, and what it proves is the reading rather
than a departure: that `readPainter` climbs to the nearest painted ancestor and counts the levels up
to it, and that `deltaMachine` carries that reading to the painted node. Reverting `readPainter`'s
climb to the immediate parent leaves the baseline with no painted-by hint at dom `209` and the
channel red; reverting `scorePaintedBy` to `ABSENT` leaves nothing to move and the channel red.

Two readings were measured and rejected on the way, both worth keeping written down. Scoring the
ancestor the hint names is self-fulfilling for the same reason — `readPainter` names whichever
ancestor paints. Comparing that ancestor's colour against the design's fill, which looks like the
right reading in English, is wrong on this corpus: every painted-by it reaches is a vector icon
stating its own white or brand colour inside a dark card, so the ancestor's colour agrees with
nothing and the comparison would report all 35 of them as departures.

It is also the one channel whose touched page is not the page its finding sits on: painting the node
itself stops the hint being read at all, so the deviation has to land on the parent.

### `setup` — proved by a run-level case, because it names no node

`setup` emits key and page facts and names no node, and every channel asserts at a node, so it hosts
no channel. It is proved instead by its own `it` over three runs of `/chal1-figma3` that differ in the
region alone, which is the knob `design_get` already takes from its caller:

- the region the design root names: the page pairs under it, the answer states no setup, and it
  reports what it read of the page;
- `0:1`, which `figma3-tagged-nodes` holds no node for: `need: 'key'`, naming the region it was
  given;
- `0:27`, the 399x0 `LINE` the pairing leaves unplaced: `need: 'page'`, naming the region and the one
  design node it held.

In both silent runs the answer carries the setup alone and no hint beside it, and reports no finding,
which is the claim — the silence that follows a setup says nothing about the page. Reverting
`readSetup` to `[]` leaves those runs reporting nothing at all and the case red.

It belongs beside the channels rather than inside the channel loop for two reasons, both structural
rather than stylistic: the loop's assertions are "the finding at this page node moved" and "nothing
moved outside this page node's subtree", and `setup` has no page node for either; and the case is
three runs told apart by a region, where a channel is a baseline and a deviation told apart by a
declaration. The harness now threads the region through `RunInput` the way `design-get.ts` threads
`args.region`, defaulting to the design root, so no product branch exists for the test.

### `escape` — proved by what the hint carries, not by a property only it can state

The earlier reading of this gap was right about the property and wrong about what needed proving.
Every escape the corpus reaches is still a property another channel deviates — `gap` takes
`column-gap`, `font size` takes `font-size`, `fill` takes `background-color` — and recording a
fixture for a property the vocabulary has no tier for is still the only way to prove the property
side. But `escape` carries a field no other kind has, the `departure` of `renders` and `suspect`, and
that is a case only `escape` can state and no channel assertion reads.

It is proved on the page root of `/chal1-figma3`, which design `0:3` states the flat paint `#f9f1f0`
for. Two scenarios declare the same `#05c168` on that node and differ in the token table alone:

- a project naming `--surface: #05c168`, the colour the page renders and not the one the design
  states, must report `departure.suspect: 'design'` and a remedy reading
  `leave background-color on --surface`, prescribing the token the page already has rather than a
  token for the value the design states;
- a project naming only `--ink: #000000` must report `departure.suspect: 'undecided'` and say that
  which of the two is wrong is not established here.

Both must name `renders` as what the page rendered. Reverting the colour value to the design side
alone — `departure: null` and no `renders` — leaves both scenarios with nothing to read and the case
red; reverting the suspect branch alone leaves the first scenario red.

The reader stays either way: on a real project, where the token vocabulary is narrower than the
corpus suggests, `escape` is the tier that keeps the answer honest.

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

**Wave 2, the connection wave — landed.** `stroke` and `effect` scored by `delta-machine` with
channels on `figma4`; the `painted-by` channel, with its verdict ceiling written down; `escape` given
the case only it can state; `setup` given its run-level case. 17 of 17 kinds proved, 16 of them by a
channel, and the one verdict that cannot move is measured and explained rather than left silent.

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

## The de-risking ledger

The risk is not that the plugin is unfinished. It is that nobody knows whether its output is useful,
and a fix that is not re-graded is a claim rather than an improvement. This table is kept honest:
a row moves to "measured" only when a graded run says so.

| finding, from a graded run                                              | action                                          | measured since?                                                                 |
| ----------------------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------- |
| 46 colour findings prescribed from the design's side alone              | fixed, `9ca5c086e0`                             | no                                                                              |
| `fom-src` scored layer names where the stamps carried the answer        | fixed, `60e7ff09e3`                             | partly — 66 departures now name a component file, which is a count, not a grade |
| the design was a hand-made mobile frame, not the kit the page came from | `apps/examples/design-playground`, `74aa83ece4` | yes — it is what the graded run measured                                        |
| the pixel pass compares a 1:1 page against a 1024-ceiling design        | lane                                            | no                                                                              |
| a false finding is joined as richly as a true one                       | lane                                            | no                                                                              |
| the boundary search gave up and said `range`                            | fixed, `0584744c06`                             | no                                                                              |
| **why 27 of 115 findings are false**                                    | lane                                            | **this is the measurement**                                                     |

The sequence that actually reduces risk, in order:

1. Classify the 27 by cause. Tuning and modelling need different work, and nobody should delete a
   reader on a hunch.
2. Make re-grading cheap, by turning the judgement a person made into a fixture and the grade into a
   command. Until that exists every fix above is unverified.
3. Re-grade with the pixel and confidence work merged, and report the two fractions rather than
   adjectives.

Completeness work — more channels, retention, `checkouts` — does not move any of this and is not
queued behind it.

## A test that cannot fail for the reason the product fails

Three hundred and twenty-five tests passed while a graded run named two of six departures a person
could see and called twenty-seven of a hundred and fifteen findings true that were not. Those are not
in tension: the suite proves something narrower than it appears to.

**What the thesis channels prove.** A deviation we chose, injected into a recording built from its own
design, lands at the node we moved. That is a regression test for the machinery and it is worth
keeping — it runs in a second and it has caught real defects all day. It cannot fail because a reader
asked the wrong question, because a pairing was confident about the wrong node, or because the answer
was useless to a person.

**What a grade must do instead.** It must cross the boundary a caller crosses. A grade that reaches
into `settleTarget` and `readDepartures` directly is grading the engine; the product is the tool
surface, where inputs are validated, where a required field breaks every caller, where the answer is
a schema and not a structure. A `reread` input made required silently broke every caller tonight while
the whole suite stayed green, and no channel could have caught it.

So, as a rule for anything that claims to measure quality rather than consistency:

1. It issues the calls a caller issues — `design_get`, then `design_check` — and reads what they
   return, not what the internals hold.
2. A schema refusal, a required input, a changed output shape must be able to fail it.
3. It scores against a judgement a person made, kept as a fixture, and counts anything nobody has
   judged as unaccounted rather than as correct.

**And the corollary that cost a lane today.** A rule fitted to one page silences another. A predicate
tuned on the playground's margins — true findings at 0.744 and 0.338, false ones under 0.13 — turned
five corpus channels advisory where they assert violated. Any threshold proposed for the verdict path
is measured against both sets before it lands, and if no rule separates them, that is the finding.

## The grader does not touch the answer key

Within an hour of writing that a grade must count anything unjudged as unaccounted rather than correct,
the orchestrator relabelled seven findings in the judgement from ambiguous to real. The grade improved
immediately — real 85 to 90, false 27 to 22 — while the plugin answered exactly as it had a minute
before. It was reverted (`0bae150db0`).

The justification was a real measurement: the design states the dark circle as
`bg-[var(--other-colors/grey/primary,#030712)]`, the page renders `oklch(0.145 0 0)`, and the package's
own `readLab`/`deltaE2000` put them **4.822 delta E** apart, against a flat floor of 1 and the 2.3 a
bound colour is measured at. The evidence says those seven are real.

It does not matter. The rule is about who may write it down:

- **The judgement is the person's.** An agent may measure, may present evidence, may argue — and may not
  edit the file it is scored against. A grader that can relabel its own answer key can always pass.
- **Evidence goes beside the judgement, never into it.** Measure the thing, write the number in a
  document or a commit message, and leave the label alone until the person moves it.
- **A grade that improves without the plugin changing is a red flag, not a win.** If real rises or false
  falls on a commit that touched no reader, no scorer and no pairing, the yardstick moved and the first
  question is who moved it.

This is the same failure as a test that cannot fail for the reason the product fails, one level up: there,
the suite measured the wrong thing; here, the grader quietly made the right thing easier.
