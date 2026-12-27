# What the design tool is still missing, measured against a live page — 2026-12-22

A live audit of `design_get` and `design_check` against `apps/examples/design-playground` at
`/pricing-01`, 1440 wide, Figma file `OeGlUQ32uOTCQS1uxqMzTL`, region `2547:18348`
(`Pricing 01 / Desktop, Light`). No product code was changed. Every number below came from a call
made today, from `pnpm run grade`, or from reading the line that produced it.

The run is identified: `design_query from: runs` reports revision 13, checkout on branch
`feat/design-experimental-skeleton`, head `f083d6eba40d6f4ac80a35674d9c5f4aa0bbece6`, `dirty: false` —
the same commit this document is committed on. The door that answered was **the Figma desktop
server** (`served: {door: "the Figma desktop server", read: "fresh", age: 0}`), which is the door the
playground configures (`apps/examples/design-playground/vite.config.ts`, `{figmaDesktopServer: true}`).
That fact turns out to decide a third of this document.

## The live answer, in numbers

`design_get`: **97 hints** over **56 places**, 14 intervals, `unpaired: 0`, `unexpressible: []`,
`unserved: []`, `unreached: []`, `unread: null`, verdict `unsettled`. Hints by kind:

| kind  | flow | gap | escape | painted-by | pad | paint |
| ----- | ---- | --- | ------ | ---------- | --- | ----- |
| hints | 41   | 21  | 18     | 8          | 7   | 2     |

`design_check`: verdict `broken`, `complete: true`, **33 causes** over **110 places**, 33 honoured
nodes, `addressed: 2`, `unpaired: 0`, `unread: null`, `unexpressible: []`. The answer is **320,774
bytes of JSON** for one region.

Across the 110 places:

|        | advisory | honoured | violated |
| ------ | -------- | -------- | -------- |
| places | 51       | 40       | 19       |

|          | confident | unconfident |
| -------- | --------- | ----------- |
| `stands` | 95        | 15          |

|         | unsought | unresolved | resolved to a file |
| ------- | -------- | ---------- | ------------------ |
| `place` | 85       | 25         | **0**              |

|                   | crops | unread |
| ----------------- | ----- | ------ |
| `pixels.pictures` | 79    | 31     |

Pixels: region `1024 × 476`, scale `0.711`, `differing: 22,242`, 59 per-pair comparisons,
`unread: []`, 2 unattributed differences.

By cause rather than by place, the 33 causes are **6 violated** (4 `escape`, 1 `flow`, 1 `paint`),
**9 honoured** (6 `flow`, 3 `gap`) and **18 advisory** (8 `painted-by`, 4 `pad`, 3 `flow`, 2 `gap`,
1 `escape`).

The offline instrument agrees with the shape of this: `pnpm run grade` on this commit reads
**real 83/85, wrong node 0/3, false 8/27, ambiguous 7, unaccounted 0**, 98 findings over 27 causes
across the four recorded pairs, and **2 predictions named, 1 at the wrong node, 3 missed**.

> Correction to the brief: the brief states "predictions 3 named / 1 at the wrong node / 2 missed".
> The instrument on this commit reads 2 / 1 / 3. Predictions 1, 3 and 5 all read `missed`.

---

## 1. Which channels never fire on a real page, and why

There are **19 hint kinds** (`src/hints/hint.ts`, `HintSchema.options`), not eighteen. Six fire on
this page. Thirteen are silent, for four different reasons, and the reasons matter far more than the
count.

### 1a. Six kinds cannot fire through the door this project uses

`readMcpDesign` builds every node of the desktop door's design with seven fields hard-coded
(`src/figma/mcp-fom.ts:53-70`):

```ts
clips: null,
stroke: null,
effects: NO_EFFECTS,
opacity: null,
reflow: null,
sizing: null,
constraints: null,
```

The REST door fills all of them (`src/figma/fom-reader.ts:314-331`: `clipsContent`, `readStroke`,
`readEffects`, `opacity`, `readReflowStatement`, `readSizing`, `readConstraints`). So these channels
are dead by construction wherever the desktop door answers:

| kind     | where it stops                                                                | line                               |
| -------- | ----------------------------------------------------------------------------- | ---------------------------------- |
| `stroke` | `readStroke` returns `[]` at `if (stroke === null)`                           | `src/hints/hint-reader.ts:1032`    |
| `effect` | `readEffect` returns `[]` when `readShadows(node.effects)` is empty           | `src/hints/hint-reader.ts:1154`    |
| `reflow` | `readHints` only calls it `node.reflow === null ? [] : …`                     | `src/hints/hint-reader.ts:1316`    |
| `size`   | `fixesTheAxis` requires `node.sizing?.[axis.growth] === 'fixed'`              | `src/hints/hint-reader.ts:760`     |
| `fill`   | `readGrowthWord` reads `node.sizing` then `node.constraints`, both null       | `src/hints/hint-reader.ts:509-515` |
| `bleed`  | `framing()` returns null at `owner.clips === null`, so no frame is ever found | `src/hints/hint-reader.ts:1284`    |

Six of nineteen channels — a third of the vocabulary, including the two the playground README
predicts as departures — are unreachable on the project the grade and the live run are both built
around. **Their thesis tests are green and no user of this door can ever see them.** The 2026-12-22
shadcn run through the REST door reported `fill` 27 and `align` 1, which is the evidence that at
least two of them are alive on the other door.

The door says nothing about this. `readMcpDesign` returns an `McpAbsence` tally, and it goes into a
log line only (`src/figma/mcp-design-source.ts:141-146`); the tool's `unread` stays `null`. An agent
reading the answer cannot tell "the design states no stroke" from "this door does not carry strokes".

### 1b. One kind cannot fire on a design named like a real design

`control` needs the Figma layer's name to be exactly one of nineteen words:

```ts
return ROLE_OF_DESIGN_NAME[node.name.trim().toLowerCase()] ?? null // src/hints/control.ts:77
```

The kit's button instance is named `Advance Round Buttons` (verified in
`test/fixtures/playground/2547-18348.get_metadata.json`). No tokenisation, no plural, no contains.
On this file the channel can never fire.

### 1c. One kind is absorbed by a tolerance

`radius` requires a corner to depart by **more than** `lengthPx`:

```ts
return design !== null && page !== null && Math.abs(page - design) > lengthPx // src/hints/hint-reader.ts:670
```

with `lengthPx: 2` (`src/pairing/tolerances.ts:8`). The README's predicted radius departure is
12px stated against 14px rendered: exactly 2, so `>` is false. This is prediction 3, and it is
discussed again in §3.

### 1d. Five kinds are silent because this page and this width do not state them

`media` needs an image fill or an `image` node (`statesMedia`, `src/hints/hint-reader.ts:164`); the
pricing frames have none. `text` fires on a word difference — it is silent at 1440 and fires at 375,
where the fixture records four `text` findings for the casing drift. `type` compares font **size**
only and the sizes agree within 2px. `align` needs the last child pushed past `gap + 2px` in the
design but not in the page. `setup` is emitted only when a region pairs to nothing
(`src/hints/setup.ts:22`), which is correct behaviour, not a gap.

### 1e. The structural point behind all of it

Every one of these readers is **deviation-gated**: it returns `[]` when the two sides agree. Only
`flow`, `gap` and `pad` are emitted unconditionally wherever an auto-layout exists, which is why they
are the only kinds that ever appear as `honoured`. For the other sixteen kinds, **silence in the
answer is the same value for "the page is right", "this design states nothing" and "this door carries
nothing"**. That is rule 1 of the five the project re-learned, applied at the level of the whole
channel instead of the field: a thing that says "unknown" must not be shaped like a thing that says
something, and here it is not even shaped — it is absent.

---

## 2. What a person reading this answer still would not know

I read the 33 causes as a developer who has to fix `/pricing-01`.

**Nothing in this answer names a file.** Of the 110 places, 85 are `place: {placed: "unsought"}` —
the place is only looked up when a hint is violated — and **all 25 that were looked up came back
`unresolved`**, meaning the page node carries no stamp. Zero findings point at a line of code.

The cause is measurable and is not in this package's scoring: the playground page renders 115
elements, of which **82 carry `data-tsd-source` and only 12 carry `data-conciv-site`** —
3 from `src/routes/__root.tsx`, 3 from `badge.tsx`, 2 from `button.tsx`, 4 from `separator.tsx`, and
**none from `src/routes/pricing-01.tsx`**, which is where the entire pricing section is written. The
dev server's client transform of `/src/routes/pricing-01.tsx?tsr-split=component` _does_ carry
`data-conciv-site="src/routes/pricing-01.tsx:42:5"`, while the transform of
`/src/routes/pricing-01.tsx` carries none (TanStack moved the JSX into the split module), and the
server-rendered HTML — `curl http://localhost:3023/pricing-01` — contains only those same 12 stamps.
A reload does not change it. So the stamps exist in the client module and never reach the DOM.
**I established the fact; I did not establish the mechanism** (most likely: the server render takes a
module whose stamps were not written, and React hydration does not add attributes the server HTML
lacks — stated as a candidate, not proven).

**Only six of the 33 causes make a claim about the page at all.** Nine say the page is right.
Eighteen are advisory, and eight of those eighteen are `painted-by` causes whose entire answer is a
restatement of the page:

> `"rgba(0, 0, 0, 0) on /S0QHjA/0/0/1/0/0/3/1/2/0, painted by /S0QHjA/0/0/1/0 5 above"`

There is no design claim in that, nothing to compare, and nothing to do. A quarter of the answer is
this.

**One cause is advisory at 14 places with `observed: null` and `stands: "confident"`** — the
`flow {axis: column, align: center, justify: start}` family. Fourteen entries that say the design
states a column, the check reached a verdict of `advisory`, and the page was observed to be… nothing.
A reader learns less than if the entry were absent.

**Of the six violated causes, none gives a developer a change to make.**

- Four are colour `escape`s (15 of the 19 violated places). Each one ends, verbatim:

  > `"the design states a colour this project cannot express while the page states one it can, and
  > the design is the side more likely wrong: leave color on --foreground until the design is
  > checked"`

  Twelve of those places are one cause (`--card-foreground`). The judgement counts this family real —
  the page genuinely differs from the kit — but the instruction the tool prints is _do nothing_.

- One is a `flow` violation at design node `2277:14560`, which the human judgement of 2026-12-22
  labels **false** ("flow axis inverted on container elements"). It carries `stands: "confident"`.
- One is a `paint` violation which §4 shows is false.

**Nothing in the answer names the thing it is about.** A finding addresses
`/S0QHjA/0/0/1/0/0/3/1/2/0` and `2547:17780`. There is no layer name, no text, no "the third feature
row of the Pro card". The crops would carry that, but they appear as digests that have to be fetched
through a second `design_query assets` call and decoded from disk.

**What would make it actionable**, in the order a developer would feel it: a file and line; a human
name for the node on both sides; one sentence per cause saying what to change in the page (or an
explicit "nothing to change here, the design is suspect" as its own verdict rather than buried in a
120-word `why`); and the advisory/painted-by families folded away from the six that carry a claim.

---

## 3. The four predictions still not named

| #   | prediction                                                                | verdict      | what stands between the tool and naming it                                                                                                                                                                                                                                                                                                            |
| --- | ------------------------------------------------------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | typeface: the kit sets Google Sans, the app renders the `font-sans` stack | `missed`     | Nothing compares the typeface: `readType` reads `node.text?.typography.size` and only that (`src/hints/hint-reader.ts:584-600`), while the family is read into the model on both doors (`src/figma/fom-reader.ts:235`, `src/figma/mcp-facts.ts:181`) and harvested on the page (`src/page/cssom-reader.ts:154`) and compared by no reader in `src/`.  |
| 3   | radius: the kit states 12px, `rounded-xl` resolves to 14px                | `missed`     | `departsAt` needs `Math.abs(page - design) > lengthPx` (`src/hints/hint-reader.ts:670`) and `lengthPx` is 2 (`src/pairing/tolerances.ts:8`); the departure is exactly 2, so a measurement tolerance is being applied to two authored numbers.                                                                                                         |
| 5   | fixed columns on mobile: 240px features, 248px copy                       | `missed`     | `fixesTheAxis` requires `node.sizing?.[axis.growth] === 'fixed'` (`src/hints/hint-reader.ts:760`) and the door this project uses sets `sizing: null` on every node (`src/figma/mcp-fom.ts:66`).                                                                                                                                                       |
| 6   | badge and card geometry                                                   | `wrong-node` | The badge's design node never wins a pair of its own; the cover joins it to the page node its parent anchors and the finding is carried — live, the badge's `pad` and `border-radius` land on the 1122×143 header block with `pairing.page: {read: "carried", through: "2682:18578", confidence: 0.48}` (`joinedEdge`, `src/pairing/cover.ts:34-53`). |

Prediction 1 is the only one of the four that needs a new comparison. Predictions 3 and 5 are each
one line away from firing — a tolerance that should not apply to authored numbers, and a field the
door throws away.

---

## 4. What the tool says that is wrong and no number tracks

The grade only scores findings the judgement covers, and the judgement was written against recordings
that carry no pictures. These claims are false or unfounded and cost a reader's trust:

**1. The arrow button: "the design states white".** Two `paint` findings (design `2540:7864` and
`2540:7871`) read:

> `states: {stack: [{layer: "solid", color: {token: "--color-white", as: "var(--color-white)"}}]}`
> `answer: {verdict: "violated", observed: "oklch(0.145 0 0)"}`

The design crop the tool itself kept for that node (`e17ab7b291a4…`) is **a near-black circle with a
white arrow in it**. The page crop (`fec294ef8a09…`) is the same circle in black. The design node is
the instance named `Advance Round Buttons`, 189 × 48 in the metadata, paired to a ~59px round icon
button. The tool's own picture contradicts the tool's own claim. A third finding, the
`escape background-color` at `2547:17601`, rides the same pair
(`pairing.page: {read: "carried", through: "2540:7864", confidence: 0.779}`) and says the design
"binds background-color to the variable default/background" while stating `#030712` — the kit's
_foreground_ value named as a background. The 2026-12-22 judgement files this family as **ambiguous**,
so no number moves when it is right or wrong.

**2. A false finding wearing the top confidence tier.** The `flow` violation at `2277:14560` is
labelled `false` by the human judgement ("flow axis inverted on container elements") and reports
`stands: "confident"`. Nothing in the answer separates it from the true findings beside it.

**3. Blank pictures presented as evidence.** Five of the twelve `--card-foreground` places report
`pixels.saw: "nothing"` while the verdict is `violated`. At `2547:17786` the page crop digest and the
design crop digest are **the same digest** (`bd168667241e…`), a 168-byte blank white PNG. The finding
carries "a picture of the node it is about" and the picture is empty on both sides. It is
evidence-shaped output with no evidence in it; worse, an agent that renders it sees agreement.

**4. The pixel region mixes coordinate spaces in one object.** `pixels.compared` reports
`region: {x: 0, y: 0, w: 1024, h: 476}` with `scale: 0.711`, while every `pairs[].box` in the same
object runs out to `x: 1281`, `y: 669`. 1024 / 0.711 = 1440 and 476 / 0.711 = 669, so the region is
the whole frame expressed in design-image pixels next to boxes expressed in page pixels, and
`outside: {page: 167936, design: 0}` is in a third frame of reference. I flag the legibility, not a
defect: I did not establish that any number here is wrong.

---

## 5. Where the tool is slow or fragile

- **The design is re-read on every call.** Three consecutive `design_get` calls on an unchanged page
  all answered `served: {read: "fresh", age: 0}`, each paying `designMs` 2,290–2,673 ms. The pairing
  _was_ reused (the store still holds 2 run rows, revisions 12 and 13, with no new row written), so
  the cost is the door, not the solve: the desktop door caches nothing, by design
  (`test/fixtures/playground/README.md`).
- **Call times**, measured: `design_get` 4,462 ms cold, then 3,259 / 2,879 / 2,558 ms;
  `design_check` 3,512 / 2,125 ms. Run row 13: `designMs 2290`, `measureMs 462`, `pairMs 45`,
  `totalMs 2797`, `widthProbes 50`, `pairsMatched 45`, `pairsTentative 34`, `pairsLost 0`,
  `pairsOrphaned 0`.
- **One answer is 320 KB.** For one region of one route at one width. A sibling route (`/pricing` on
  `shadcn-start`) is already known to break the socket at 16 MB.
- **`pnpm run grade` does not run in a fresh worktree.** First invocation died with
  `ERR_MODULE_NOT_FOUND … @internal/log/dist/index.js`; it needs
  `turbo run build --filter=@conciv/plugin-design-experimental` first, which the script's own usage
  text does not say. After the build it runs in 2.1 s.
- **Nothing failed and nothing needed a retry today.** Both tools answered every time, the desktop
  door answered every time, `unreached` was empty on every call. The known desktop-door failure modes
  (the file not being the active tab; the silent structure-only partial) were not reproduced and this
  run says nothing about them.

---

## The gaps, ranked by what a person would feel

1. **No finding names a file or a line.** Zero of 25 looked-up places resolved. The tool can tell you
   something is wrong and cannot tell you where to go. (Certain. The stamping fact is measured; the
   mechanism behind it is a candidate, not proven.)
2. **Six of nineteen channels cannot fire on the door this project uses, and the answer never says
   so.** `unread: null` over seven fields the door discards. Silence is indistinguishable from
   agreement. (Certain.)
3. **The one family the tool reports confidently asks the reader to change nothing** — 15 of 19
   violated places end "leave … until the design is checked". (Certain, though whether the
   `suspect: design` heuristic is right in general is not something this run can establish.)
4. **False findings are indistinguishable from true ones.** A known-false `flow` reads `confident`; a
   `paint` finding is contradicted by its own crop; a `violated` finding ships a blank identical pair
   of pictures. (Certain for these three; I did not sweep the whole answer for more.)
5. **Nothing in the answer is named.** Keys on both sides, pictures only by digest behind a second
   call. (Certain.)
6. **Two of the README's five predicted departures are one line from being named** (a 2px tolerance
   applied to authored numbers; a field the door nulls) **and a third has no comparison at all**
   (typeface). (Certain.)
7. **Advisory volume.** 18 of 33 causes and 51 of 110 places make no claim; 8 causes merely restate
   the page. (Certain.)

## What I could not establish

- Why the route's JSX is unstamped in the rendered DOM while its client module carries the stamps.
- Whether the arrow-button findings are false because of the pair or because of how the instance's
  fill is read — both are consistent with what I measured, and I did not separate them.
- Whether `stroke`, `effect`, `reflow`, `size` and `bleed` produce _useful_ findings through the REST
  door on this design. I established only that the desktop door cannot produce them at all, and that
  `fill` and `align` did fire through REST on a different design on 2026-12-21.
- Anything about `/pricing-01` at 375, or about either `/pricing-02` frame, live. Those come from
  `pnpm run grade` and the recordings alone.
- Whether `pixels.compared.outside` is correct; I only observed that three coordinate spaces meet in
  one object without saying which is which.
