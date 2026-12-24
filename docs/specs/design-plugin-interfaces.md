# The design plugin: interfaces

Status: design, decided 2026-12-17. Interfaces only. No runtime is written from this document; the
next step after approval is the plan.

Package: `packages/plugins/design-experimental`, private and unpublished. The current
`packages/plugins/design` keeps working and is deleted when the new one reaches parity. Nothing is
carried over from it except the Figma key handling and its options.

## Intent

An agent is given a Figma URL and a page. The plugin tells it what to build, as data, and later tells
it whether what it built honours the design. The product claim is that the plugin never hands the
agent a hard-coded pixel: everything it says is a token, a relationship, or an intrinsic CSS value,
so the result is responsive by construction rather than by a later pass.

Two flows, one machinery:

- **A — empty page.** The agent gets the design in terms of the repo's own components and tokens,
  builds, and verifies region by region until each is done.
- **B — existing page, design changed.** The same calls, except identity already exists, so only what
  moved is re-computed and re-reported.

## Goals

- Every value the agent receives is a token reference, a named relation, an intrinsic CSS value, or
  an explicit escape that carries a reason.
- Pairing between the design and the code is computed once, frozen when confident, and does not move
  on its own afterwards.
- Identity survives edits, dev-server restarts, branch switches and file moves, with nothing written
  into the user's source files.
- Every stage is a pure function that can be run, tested and replaced alone.
- Any pairing algorithm can be swapped by replacing one Effect Layer, with no other code change.
- Both tools are fast enough to sit inside an agent's edit loop, and the interfaces make the slow
  implementation impossible to write.

## Non-goals

- The x-ray overlay. Not in this package, not in this document.
- Image-as-design (OCR, segmentation). The source interface admits it later; no implementation now.
- A run history, a rounds table, or any per-iteration record. State is current state.
- Judging aesthetics. The plugin reports what the design asks and what the page does.

## Anti-goals

Things that mean this failed even if it runs:

- A hint that contains a pixel outside `escape`.
- A pair that changes between two calls with no change in the design or the code.
- A stage that cannot be run without a browser, a dev server, or a Figma key.
- A path where the agent is asked to write or maintain ids.

## Constraints

- Functions only, no classes. No IIFEs. No code comments.
- **zod is the law.** The hint vocabulary is written in zod and used directly as the tools' output
  schema, so the published schema is the real one and `z.number()` can be counted in one file.
  Effect is the grammar for services, Layers, scopes and error channels; `Schema` is not used for the
  vocabulary.
- Plugins use the plugin APIs, never the app APIs behind them.
- State is created by its owner and passed in. No module-level state.
- No code exists for tests: a test reaches the product through the rpc, the plugin API or the config.

## Approaches considered

**Packaging.** One package (chosen). A pure core plus a plugin shell was rejected: the plugin API
already provides what is needed, and the second package buys enforcement at the cost of a build edge
and a split to navigate on every change. A third bench package was rejected for now; the benchmark
lives in this package's tests until it earns its own home.

**Build order.** Interfaces first, no runtime: every service, machine signature and schema, so the
shape of the work and its gaps are visible before anything is implemented. This replaces an earlier
plan of a thin vertical slice; the pairing algorithm is expected to be replaced more than once, and
discovering a missing seam after three stages are written costs more than writing the seams first.

## Done, for the interfaces change

- Every type, service tag and machine signature compiles.
- The hint schema is real, and its tests prove what it **refuses**: a pixel outside `escape`, a
  margin, an offset, a width or height as a value, a line-height in pixels.
- Services have tags and no Layers. Machines have signatures and no bodies.
- `z.number()` appears once in the vocabulary file, inside `escape`; a test asserts the count.
- The package is private, so it takes no changeset. Unimplemented stages are declared to fallow as
  intentionally unreferenced until the plan's first slice lands.

## The five models

Each model is read by its own reader, keyed by its own native key, with no knowledge that the others
exist. Each can be constructed, tested and replaced alone.

| model                     | key                     | holds                                                                                    | read by       |
| ------------------------- | ----------------------- | ---------------------------------------------------------------------------------------- | ------------- |
| COM — Conciv Object Model | stamp key               | project id, session id, page id, route, call site, instance, fingerprint                 | `ComReader`   |
| FOM — Figma Object Model  | Figma node id           | design tree: boxes, text, fills, auto-layout, variables, variants                        | `FomReader`   |
| DOM                       | element path, per width | tag, box, text, children, image marks, role and label                                    | `DomReader`   |
| CSSOM                     | declaration             | winning declarations, authored form, custom properties, cascade order, container context | `CssomReader` |
| SRC                       | `file:line:column`      | call site, the component it instantiates, props shape                                    | `SrcReader`   |

No model is the spine. A spine is a projection, chosen per read.

The repo's component catalog stays inside SRC rather than becoming a sixth model: it is the same
evidence (`file:line:column` and what is rendered there), aggregated. If a second consumer appears
that needs the catalog without SRC, it earns its own model then.

## Shared types

```ts
type Tree<N> = {readonly root: N; readonly byKey: Readonly<Record<string, N>>}

type Hashed = {readonly hash: string}

type Fingerprint = string & {readonly brand: unique symbol}

type Deadline = {readonly ms: number}

type Partial<A> = {readonly value: A; readonly complete: boolean; readonly pending: readonly Ref[]}
```

`hash` is a subtree hash carried on every node and on every machine's input and output. A machine
compares the incoming hash with `previous` and returns `previous` when they are equal; the hash is
data, never a separate parameter.

## Edges

Relations live outside the trees.

```ts
type Model = 'com' | 'fom' | 'dom' | 'cssom' | 'src'
type Ref = {readonly model: Model; readonly key: string}

type EdgeKind = 'fom-com' | 'fom-dom' | 'fom-src' | 'fom-fom' | 'com-dom' | 'com-src' | 'dom-cssom'

type Cardinality = 'one' | 'many-to-one' | 'one-to-many' | 'painted-by'

type EdgeReason =
  | {readonly by: 'stamp'}
  | {readonly by: 'cascade'}
  | {readonly by: 'vote'; readonly ballots: readonly Ballot[]}
  | {readonly by: 'name'; readonly term: string}
  | {readonly by: 'carried'; readonly from: Ref}
  | {readonly by: 'declared'}

type Moved = {readonly from: Ref; readonly why: EdgeReason}

type Edge = {
  readonly kind: EdgeKind
  readonly left: Ref
  readonly right: Ref
  readonly cardinality: Cardinality
  readonly reason: EdgeReason
  readonly confidence: number
  readonly margin: number
  readonly pinned: boolean
  readonly moved: Moved | null
}

type Ballot = {readonly candidate: Ref; readonly score: number; readonly won: boolean}
```

The set of kinds is closed. A new strategy that needs a new pair of models adds a kind here first.

Exact kinds carry `confidence: 1`, `margin: 1` and a `reason.by` of `stamp` or `cascade`:
`com-dom` (the stamp is on the element), `com-src` (the stamp carries the location), `dom-cssom`
(the cascade names the winner). Computed kinds are produced by `Pair`: `fom-com`, `fom-dom`,
`fom-src`, `fom-fom`.

A pin is an edge with `pinned: true`, whatever it joins. The pin store keeps edges.

`moved` holds the **last** move only, not a log: enough to see a flapping pair without keeping
history. It is cleared when the edge is pinned.

### Projections

```ts
type Attached = Hashed & {
  readonly ref: Ref
  readonly fom: readonly Ref[]
  readonly com: readonly Ref[]
  readonly dom: readonly Ref[]
  readonly cssom: readonly Ref[]
  readonly src: readonly Ref[]
  readonly children: readonly Attached[]
}

type View = (input: {readonly spine: Model; readonly edges: readonly Edge[]}) => Tree<Attached>
```

`view({spine: 'com'})` yields the joined tree with the other models hanging off stamp keys.
`view({spine: 'fom'})` pivots the same data on design nodes. Projections are pure walks.

## Regions

```ts
type Region = Ref & {readonly model: 'fom'}
```

A region is a FOM node — in practice a frame or a section of the design. FOM exists before anything
is built, so flow A can name regions on an empty page, and a region keeps its name across a rebuild
because Figma node ids are stable. `design_check` takes exactly one region; no interface accepts a
page.

## Services

Effect services, each replaceable by Layer. Signatures are the contract; implementations are not part
of this document.

**Where each one runs.** Engine: `DesignSource`, `Catalog`, `Vocabulary`, `Candidates`, `Scorer`,
`Solver`, `Stabiliser`, `Collapser`, `Resolver`, `MappingStore`, `Anchor`, `CheckScorer`, `Bench`. Browser (reached over the plugin rpc): `Measurer`,
and the `DomReader`/`CssomReader` it drives. Bundler hooks: `Stamper`, `Carrier`. Every machine runs
in the engine.

````ts
type DesignSource = {
  readonly read: (input: {readonly ref: DesignRef}) => Effect.Effect<Tree<FomNode>, DesignError>
}

type Stamper = {
  readonly transform: (input: {readonly code: string; readonly file: string; readonly root: string})
    => Effect.Effect<{readonly code: string; readonly map: SourceMap} | null, DesignError>
}

type Carrier = {
  readonly carry: (input: {readonly before: KeyedFile | null; readonly after: readonly Opening[]})
    => Readonly<Record<number, string>>
  readonly changed: (input: {readonly root: string}) => Effect.Effect<readonly string[], DesignError>
}

type Catalog = {
  readonly at: (fingerprint: Fingerprint) => Effect.Effect<Tree<SrcNode>, DesignError>
}

type Vocabulary = {
  readonly at: (fingerprint: Fingerprint) => Effect.Effect<Dialect, DesignError>
}

type Dialect = {
  readonly tokens: readonly TokenEntry[]
  readonly authored: (token: string) => AuthoredForm | null
  readonly containerQueries: boolean
}

type Measurer = {
  readonly read: (input: {
    readonly page: PageRef
    readonly widths: readonly number[]
    readonly region: Region | null
    readonly deadline: Deadline
  }) => Effect.Effect<Partial<readonly Measured[]>, DesignError>
}

type Measured = {
  readonly width: number
  readonly dom: Tree<DomNode>
  readonly cssom: Tree<CssomNode>
}

Pairing is four services, not one. Each stage is replaceable on its own, and a bench run is any
combination of the four. A single `Pairer` would weld candidate generation, scoring, assignment and
stabilisation together, and a thesis could then only be tested by rewriting the whole thing.

```ts
type Pairing = {
  readonly candidates: Candidates
  readonly scorer: ScorerFactory
  readonly solver: Solver
  readonly stabiliser: Stabiliser
}

type Pair = (input: {
  readonly kind: EdgeKind
  readonly left: Tree<Node>
  readonly right: Tree<Node>
  readonly seeds: readonly Seed[]
  readonly previous: Mapping | null
  readonly pairing: Pairing
  readonly deadline: Deadline
}) => Effect.Effect<Partial<Mapping>, DesignError>
````

**Candidates.** Narrows the search before anything expensive runs. A dense matrix at two thousand
nodes a side is four million cells; eight candidates a node is sixteen thousand.

```ts
type Candidates = (input: {
  readonly left: Tree<Node>
  readonly right: Tree<Node>
  readonly keep: number
}) => Effect.Effect<Candidacy, DesignError>

type Candidacy = {
  readonly of: (node: Ref) => readonly Ref[]
  readonly dropped: number
}
```

**Scorer.** Produced by a factory that sees both whole trees first. This is the change that matters:
a per-pair function alone cannot express a weight measured against a null, a global offset fitted
across all candidates, or a term that reads already-matched descendants. The factory computes those
once; the returned function stays pure and per-pair.

```ts
type ScorerFactory = (input: {
  readonly left: Tree<Node>
  readonly right: Tree<Node>
  readonly candidacy: Candidacy
  readonly rules: Tolerances
  readonly dialect: Dialect
}) => Effect.Effect<Scorer, DesignError>

type Scorer = (input: {readonly left: Node; readonly right: Node; readonly context: ScoreContext}) => Score

type Score = {readonly total: number; readonly terms: Readonly<Record<string, number>>}

type ScoreContext = {
  readonly parent: Edge | null
  readonly settled: Settled
  readonly seeds: readonly Seed[]
}

type Settled = {
  readonly below: (left: Ref, right: Ref) => {readonly shared: number; readonly left: number; readonly right: number}
}
```

`terms` is named per contribution, never one opaque number: the agent is told why a pair was made,
and a term can be audited, reweighted or removed without touching the rest. `settled` reports how
many descendants of two nodes are already paired, which is what a container term needs and what a
single `parent` edge cannot carry.

**Solver.** Turns scored candidates into a set of edges. The one place the matching strategy lives,
and the only service that has to change to go from greedy to optimal assignment to edge cover.

```ts
type Solver = (input: {
  readonly costs: CostMatrix
  readonly cardinality: Cardinality
  readonly refuse: RefusalPrice
  readonly deadline: Deadline
}) => Effect.Effect<Partial<readonly Edge[]>, DesignError>

type RefusalPrice = (node: Ref) => number
```

Leaving a node unpaired is priced, not thresholded: a wrapper costs little to leave alone, a text
node costs a lot. A refusal that beats every candidate is an honest `orphan`, not a forced bad pair.

**Stabiliser.** Decides what the mapping becomes given what it was. Nothing else may read
`previous`, so every path from last run's answer to this one passes through one service.

```ts
type Stabiliser = (input: {
  readonly fresh: readonly Edge[]
  readonly previous: Mapping | null
  readonly band: Band
}) => Effect.Effect<Mapping, DesignError>

type Band = {
  readonly incumbent: number
  readonly margin: number
  readonly mint: number
  readonly retire: number
}

type Mapping = {
  readonly edges: readonly Edge[]
  readonly at: (node: Ref) => Standing | null
  readonly revision: number
}

type Standing =
  | {readonly state: 'matched'; readonly edge: Edge; readonly runs: number}
  | {readonly state: 'tentative'; readonly edge: Edge; readonly runs: number}
  | {readonly state: 'lost'; readonly was: Edge; readonly missing: number}
  | {readonly state: 'orphan'; readonly tried: readonly Ballot[]}
```

`incumbent` is the bonus last run's pair carries, so a challenger must win by a margin rather than
by a hair. `margin` is the floor below which a pair is reported `tentative` instead of committed.
`mint` and `retire` are deliberately different numbers: a new identity costs a visible change
downstream, a destroyed one costs a re-anchor from nothing, so the optimal policy is a band rather
than a point.

The incumbent bonus is capped, and never beats real evidence. Left uncapped it decays into
accretion: a pair that survives only on its own history, outliving the evidence that justified it.
A drift pass re-scores persisted edges cold, with the bonus set to zero, and reports every edge that
only the bonus was holding up.

type Collapser = {
readonly fold: (tree: Tree<FomNode>) => {readonly tree: Tree<FomNode>; readonly painted: readonly Edge[]}
}

type Resolver = {
readonly resolve: (input: {readonly value: DesignValue; readonly dialect: Dialect}) => Resolved
}

type Resolved =
| {readonly tier: 'token'; readonly token: string; readonly authored: AuthoredForm}
| {readonly tier: 'intrinsic'; readonly value: IntrinsicValue}
| {readonly tier: 'escape'; readonly px: number; readonly why: string}

type MappingStore = {
readonly read: (input: {readonly route: string; readonly design: DesignRef})
=> Effect.Effect<Mapping | null, DesignError>
readonly write: (input: {readonly route: string; readonly design: DesignRef; readonly mapping: Mapping})
=> Effect.Effect<void, DesignError>
readonly openings: (file: string) => Effect.Effect<KeyedFile | null, DesignError>
readonly keep: (input: {readonly file: string; readonly keyed: KeyedFile}) => Effect.Effect<void, DesignError>
}

type Anchor = {
readonly find: (input: {readonly bundle: Bundle; readonly tree: Tree<Node>}) => Found
}

type Bundle = {
readonly id: string | null
readonly path: readonly number[]
readonly digest: string
readonly quote: {readonly text: string; readonly before: string; readonly after: string} | null
readonly ancestor: string | null
}

type Found =
| {readonly by: 'id' | 'path' | 'digest' | 'quote' | 'ancestor'; readonly node: Ref}
| {readonly by: 'orphan'}

type Bench = {
readonly run: (input: {
readonly pages: readonly LabelledPage[]
readonly pairing: Pairing
readonly edits: readonly Edit[]
}) => Effect.Effect<Report, DesignError>
}

type Report = {
readonly placed: {readonly matched: number; readonly missed: number; readonly spurious: number; readonly error: number}
readonly flips: number
readonly perPage: readonly {readonly page: string; readonly placed: number}[]
}

type CheckScorer = {
readonly verdict: (input: {readonly deltas: readonly Delta[]; readonly coverage: Coverage}) => Verdict
}

type Verdict = 'unbuilt' | 'partial' | 'done'

````

**A pairing reads every tree it can, not two.** `fom-dom` alone throws away the source. The same Figma
node is reachable through the DOM element, through the stamped key that element carries, and through the
JSX opening that key names, and each route carries evidence the others do not: the DOM has geometry and
text, the source has the component's name, its props and the shape a developer wrote, and the stamp
joins them. A candidate supported by two routes is worth more than one supported by one, and that is a
term, not a separate pass.

This is why `EdgeKind` is closed and small rather than a single pair. A page's solve may consume
`fom-dom`, `com-dom` and `com-src` together, and a hint needs `fom-src` in the end regardless, because a
hint addresses a line of code and not a rendered box.

The order matters for cost, not for correctness: the cheap, nearly-certain routes run first, and their
agreements seed the expensive one. A stamped key that resolves is worth more than any amount of
geometry, and a page whose stamps all resolve barely needs a matcher at all.

**Seeds are evidence, not law.** A stamped key, a unique string, an image digest: each enters the
score as a large term, and never as a constraint on what the solver may consider.

```ts
type Seed = {readonly left: Ref; readonly right: Ref; readonly weight: number; readonly why: EdgeReason}
````

A seed that is merely strong loses to overwhelming contrary evidence and is reported as a conflict.
A seed that is law cannot lose, so one stale key silently corrupts every decision beneath it, and the
error is unrecoverable by anything short of deleting the mapping. The price of softness is that a
correct seed can be overruled by a bad scorer; the bench measures how often that happens, and the
weight answers to that number.

The same rule governs a key that cannot be found. An id is the primary anchor and the only one with
a guarantee — it survives any edit that does not delete the thing it is written on — but it does not
survive a branch checkout, a wholesale file rewrite, or a copy that duplicates it. So every anchored
node carries a `Bundle` of redundant descriptors, tried in order, with `orphan` as a real outcome
rather than a wrong match. The measured recovery rate for this pattern is high and never one; a
design that assumes it is one mis-anchors silently. On the Figma side the same applies: node ids
survive edits but not a component detach, a copy, or a re-created frame.

`Bench` is a service like any other, present from the first commit. Every claim about one strategy
beating another resolves to a `Report`, and nothing in this document is believed until it does. Its
`flips` count is the number of pairs that changed under a small synthetic edit — the direct measure
of the failure this design exists to prevent.

`DesignError` is one tagged union per failure the agent can act on (unreachable source, refused key,
unparsed file, page gone, deadline passed), following the existing `designErrors` style.

## Machines

Pure functions, one folder each, no IO, no service access.

```ts
type Machine<In extends Hashed, Out extends Hashed> = (input: In, previous: Out | null) => Out
```

| folder      | machine            | in to out                                             |
| ----------- | ------------------ | ----------------------------------------------------- |
| `design/`   | `tree-machine`     | source document to FOM tree                           |
| `collapse/` | `collapse-machine` | FOM tree to tree plus `painted-by` edges              |
| `layout/`   | `layout-machine`   | FOM tree to axis, wrap and align per container        |
| `widths/`   | `widths-machine`   | FOM tree plus page queries to the widths that matter  |
| `identity/` | `key-machine`      | openings before and after to carried keys             |
| `identity/` | `site-machine`     | JSX to call sites and instances                       |
| `page/`     | `elements-machine` | measured DOM and CSSOM to elements per width          |
| `pair/`     | `anchor-machine`   | edges to anchors and the subtree each owns            |
| `pin/`      | `pin-machine`      | edges plus margins to pins, demotions and reasons     |
| `resolve/`  | `token-machine`    | design value plus dialect to a `Resolved`             |
| `hint/`     | `hint-machine`     | projection to the hint set for a region               |
| `check/`    | `delta-machine`    | hints plus observed to honoured or violated, per hint |
| `check/`    | `verdict-machine`  | deltas plus coverage to a verdict                     |

## The hint vocabulary

A hint is one row the agent acts on. There is no prose in the output.

Values resolve down a ladder and stop at the first tier that expresses the intent:

1. **token** — a name that exists in the repo, emitted in the repo's authored form.
2. **intrinsic or relative** — `1fr`, `min-content`, `fit-content`, `auto-fit` with `minmax`,
   `aspect-ratio`, and units anchored to type (`em`, `ch`, `lh`) or to the container (`%`, `cqi`).
3. **escape** — a raw number with a mandatory reason.

```ts
const Amount = z.union([Token, Relation]) // no number in this union
const Token = z.object({token: z.string(), as: z.string()}) // `as` is the authored form
const Relation = z.enum(['remaining', 'content', 'min-content', 'fit-content', 'equal', 'parent'])

const Flow = z.object({
  kind: z.literal('flow'),
  target: RefSchema,
  axis: z.enum(['row', 'column', 'layered']),
  wrap: z.enum(['none', 'at-child-min', 'auto-fit']),
  align: z.enum(['start', 'center', 'end', 'baseline', 'stretch']),
  justify: z.enum(['start', 'center', 'end', 'between', 'around']),
})

const Gap = z.object({
  kind: z.literal('gap'),
  target: RefSchema,
  amount: Amount,
  axis: z.enum(['both', 'row', 'column']),
})

const Pad = z.object({kind: z.literal('pad'), target: RefSchema, block: Amount, inline: Amount})

const Fill = z.object({kind: z.literal('fill'), target: RefSchema, share: Relation, basis: z.enum(['content', 'zero'])})

const Place = z.object({
  kind: z.literal('place'),
  target: RefSchema,
  at: z
    .enum(['top-start', 'top', 'top-end', 'start', 'center', 'end', 'bottom-start', 'bottom', 'bottom-end'])
    .nullable(),
  overhang: z.enum(['inside', 'half', 'outside']),
  x: Percent.nullable(),
  y: Percent.nullable(),
  anchor: RefSchema.nullable(),
})

const Media = z.object({
  kind: z.literal('media'),
  target: RefSchema,
  as: z.enum(['icon', 'art', 'photo', 'logo', 'background']),
  ratio: z.string().nullable(),
  size: z.union([z.literal('1em'), IconStep, Percent, Token]),
  fit: z.enum(['cover', 'contain', 'none']),
  decorative: z.boolean(),
})

const Type = z.object({
  kind: z.literal('type'),
  target: RefSchema,
  token: Token,
  measure: Ch.nullable(),
  lines: LinesAtWidth.nullable(),
  trim: z.enum(['none', 'cap-alphabetic']).nullable(),
})

const Paint = z.object({kind: z.literal('paint'), target: RefSchema, stack: z.array(PaintLayer)}) // ordered, tokens only

const Reflow = z.object({
  kind: z.literal('reflow'),
  target: RefSchema,
  on: z.enum(['container', 'viewport']),
  at: z.number().int(),
  becomes: z.enum(['row', 'column', 'wrap']),
  order: z.array(RefSchema).nullable(),
})

const Align = z.object({kind: z.literal('align'), target: RefSchema, push: z.enum(['auto', 'start', 'end'])})

const Bleed = z.object({
  kind: z.literal('bleed'),
  target: RefSchema,
  edge: z.enum(['inline', 'block', 'both']),
  to: z.enum(['container', 'viewport']),
  why: z.string().min(1),
})

const PaintedBy = z.object({kind: z.literal('painted-by'), node: RefSchema, parent: RefSchema, layer: z.number().int()})

const Setup = z.object({
  kind: z.literal('setup'),
  need: z.enum(['vocabulary', 'page', 'key']),
  run: z.string(),
  why: z.string().min(1),
})

const Escape = z.object({
  kind: z.literal('escape'),
  target: RefSchema,
  property: z.string(),
  px: z.number(),
  why: z.string().min(1),
})
```

`Reflow.at` is a width in CSS pixels; it names a breakpoint, not a size applied to an element, and is
the one number outside `escape` that is allowed. `PaintedBy.layer` and `Place` percentages are
likewise structural rather than dimensional. Everything that sizes or positions an element goes
through `Amount`, `Relation`, a ratio, or `escape`.

**Container queries are the default stance**, with a viewport fallback: `Reflow.on` is `container`
unless the dialect shows no container usage and the component appears in exactly one context, in
which case it is `viewport`.

What the vocabulary cannot express, by construction:

- margins, except `Align.push` and `Bleed`
- `top`, `left`, `right`, `bottom` offsets: position is `Place`
- `width` and `height` as values: size is `Fill`, a ratio, or a percentage of a container
- `line-height` in pixels: tokens or unitless only

Media sizes follow what the thing is: an icon beside text is `1em`; an icon in a control takes a named
step; art is a ratio plus a percentage width; a photo is a ratio plus `object-fit`; a logo is a ratio
plus a height in `em`.

A decorative element with no edge relationship uses `Place` with `x`/`y` percentages; `escape` is for
what percentages cannot say.

## The two tools

No rounds, no iteration counters, no per-call history. Each tool is one Effect that calls services for
the outside world and hands pure data through machines in order.

```
design_get:   DesignSource -> tree -> collapse -> layout -> widths
              -> elements (Measurer, Catalog, Vocabulary)
              -> pair -> anchor -> pin -> resolve -> hint

design_check: MappingStore -> elements at each width
              -> pair, inside anchors only -> delta -> verdict -> hint
```

```ts
const GetInput = z.object({
  design: z.string(), // the Figma URL
  page: PageRefSchema.nullable(), // defaults to the calling tab
  region: RegionSchema.nullable(), // defaults to the whole design
  document: z.unknown().nullable(), // a pasted Figma document instead of REST
})

const GetOutput = z.object({
  design: DesignRefSchema,
  regions: z.array(z.object({region: RegionSchema, verdict: VerdictSchema})),
  hints: z.array(Hint),
  unpaired: z.array(RefSchema),
  pins: z.number().int(),
  complete: z.boolean(),
  pending: z.array(RefSchema),
})

const CheckInput = z.object({
  region: RegionSchema,
  page: PageRefSchema.nullable(),
})

const CheckOutput = z.object({
  region: RegionSchema,
  verdict: VerdictSchema,
  hints: z.array(Hint), // what is still violated, same vocabulary
  honoured: z.array(RefSchema),
  unpaired: z.array(RefSchema),
  complete: z.boolean(),
  pending: z.array(RefSchema),
})
```

`design_get` is the pairing authority: it is the only caller that mints anchors. `design_check` takes
pins as given and may mint only inside an anchor that `design_get` created; anything outside a pinned
region returns in `unpaired`. So every pin traces back to a `design_get`.

Each call carries, from the plugin context rather than from the agent: session id, page or tab id,
route, project root, git fingerprint, design ref, and the widths the page can render.

### Speed, stated in the types

- every machine is incremental: input and output carry a subtree hash, and an equal hash returns
  `previous` untouched
- `Measurer.read(widths)` is batched; no interface measures one width, so the slow loop cannot be
  written
- `Catalog.at(fingerprint)` and `Vocabulary.at(fingerprint)` are cache-shaped, so a stale read is not
  expressible and a fresh read covers only changed files
- the pairer takes pins as input, so its cost falls as the page is matched
- every tool takes a deadline and answers `Partial`: a slow page degrades to fewer hints, never to a
  hang
- `design_check` takes a region, and no interface accepts a whole page

## Identity

Identity is a claim about an event, not a measure of likeness. Two nodes correspond because one was
built from the other; similarity is the evidence for that claim, never its definition. So every edge
records why it exists, and a pair whose evidence has decayed is reported rather than quietly kept.

Pairing is computed once and then repaired.

- The bundler transform stamps every JSX opening with `data-conciv-key`, `data-conciv-source`
  (`relative/path.tsx:line:column`, read from the file on disk) and `data-conciv-site` (the call site,
  so a kit component is credited with what it renders). Nothing is written into the user's files.
- Key resolution order: a key literally present in the file, then a key carried across the edit, then
  a newly minted key.
- Carrying is two passes over the file's JSX openings: a diff on exact opening text, then, inside each
  gap, alignment by tag alone. A styling edit, an attribute change, an inserted sibling or a deleted
  one all keep their keys.
- The keyed openings persist per project, so a dev-server restart, a branch switch or a pull diffs the
  persisted version against disk rather than re-minting. Git is the change oracle: the tree hash plus
  the dirty list bounds which files are diffed at all. Renames are handled by git rather than ignored.
- The mapping is per project, keyed by route and design ref, so a new chat does not re-pair a matched
  page.
- A key that is copied is duplicated, not shared. First occurrence keeps it, every later one is
  re-minted, and the duplication is recorded.

## Scoring and stability

Every stage emits its own score: collapse (is this node paint), layout (is this a row), pair
(best minus second), token (how near the named token), verdict (is this region done).

A pair's confidence is bounded by its parent's: a child cannot be surer than the container it was
searched inside. Confident pairs become anchors and pin the structure; the search for everything else
happens inside them. A later stage may contradict an earlier one, which demotes the pair and triggers
a local re-pair rather than patching the output.

The unit that re-pairs is the subtree under an anchor, so a region that is `done` can be frozen and
left alone, which is what lets the agent work region by region and receive the same hints.

**A term is a measured ratio, not a chosen weight.** Each contribution to `total` is the log of two
probabilities: that the feature agrees when the pair is real, over that it agrees when the pair is
random. The second is free — shuffle one side against the other on the same page and measure what
chance scores. The first is estimable from the unpaired candidate pile without labels. Weights
picked by hand are a guess about exactly these two numbers, and both can be read off the page
instead.

That keeps the labelled corpus for judging rather than fitting. It is small enough that a number
tuned against it and then reported from it means nothing, so a strategy is accepted on pages it was
never fitted on, and a claim that one beats another survives a paired test over the per-page scores
or is not made.

**Three outcomes, not two.** Between committing and refusing there is a band where the evidence does
not separate the best candidate from the next, and a pair there is reported `tentative`. The agent
is told to verify rather than to trust, which is a cheaper failure than a confident wrong pair and
an honest one. The width of the band is set from a target error rate, not from taste.

**Stability is a property of the band, not of the matcher.** A deterministic matcher gives the same
answer on the same input, which is necessary and not sufficient: the failure is a near-tie whose two
scores drift past each other on an unrelated edit, and no amount of care inside a single run can see
that. The only cure is to remember the previous answer and require a challenger to win by a margin,
which is why `previous` is an input to pairing and why `Stabiliser` exists as its own service.

Near-degeneracy and instability are the same phenomenon measured twice: wherever two assignments are
nearly equal, a small perturbation reorders them. So the margin is also the diagnostic. A page whose
margins are thin is a page whose pairing will flap, and that is reportable before any user sees it.

## Tolerances

A tolerance is a number about human perception, so it is measured, cited, and carries its unit. None
of the following is ours to choose.

- **Alignment is near-exact.** Two edges that are meant to line up are judged at roughly a pixel: a
  shared row, column or baseline is the most precise comparison the eye makes.
- **Placement scales with separation.** An element judged against a reference some distance away
  tolerates a few percent of that distance. One constant cannot serve both this and the line above,
  which is why a single pixel budget has never matched a designer's judgement.
- **Spacing is compared as a ratio.** Grouping strength falls off with relative distance, so a
  spacing change matters when it changes which grouping wins, and not otherwise. A container edge
  outranks any spacing change inside it.
- **Colour is a perceptual difference.** Not a channel distance; the threshold is where a difference
  becomes noticeable, and it needs a spatial correction before it is applied to text and edges rather
  than to flat areas.
- **The channels are ordered.** Position is judged more precisely than length, length than angle,
  angle than area, area than colour. The tolerances are ordered to match, tightest on position.
- **A reported difference must beat chance.** A structure is worth reporting when the number of times
  it would arise in a random layout of the same size is below one. That is a test against a null, and
  it replaces a threshold chosen by eye.
- **The comparison is asymmetric.** Missing from the build and extra in the build are different
  faults with different costs; a symmetric distance states otherwise and is the wrong shape.
- **Differences are reported on paired elements.** An unpaired extra is reported as unpaired. A
  difference between two things that were never the same thing is noise.

## What one frame can and cannot say

A single Figma frame determines flow, gaps, padding and alignment: those are over-determined by the
geometry within one rendering.

**It also states much of the responsive behaviour, and this document previously said otherwise.** The
literature that measures one-frame inference — InferUI's 92%, Mockdown's underdetermination — is about
recovering constraints from _pixels_, because a screenshot is all those systems had. Figma is not a
screenshot. The designer declared the behaviour and it is in the node: `sizing` says `FIXED`, `HUG` or
`FILL` for a child of an auto-layout frame, and `constraints` says how an absolutely placed child
answers its parent resizing. Those are read, not inferred, and a `fill` hint from one frame rests on a
statement rather than a guess.

What one frame still cannot give is anything the designer did not state: a direction swap, a wrap, an
element hidden below some width. No field expresses those, so each is observed in a supplied frame or
asked for — no number of frames on one side of a breakpoint reveals it.

Where the design states nothing and the geometry is all there is, the old caution holds: fixed, filled,
proportional and clamped all reproduce one frame exactly and disagree everywhere else, so such a hint
is a guess from a stated prior and is labelled as one.

The prior that fills the gap is named, not hidden: flow over absolute placement, one gap over many
margins, padding on the container over margins on the children, and the project's own spacing scale
over an arbitrary number.

An inferred rule is checked by rendering it. A hint is emitted after its constraint has been laid out
in a real engine and the result compared against the frame it came from; a hint that was never
re-rendered is a guess wearing the costume of a measurement.

## How signals combine, and why not by weights we choose

Nothing here is invented. Combining evidence from several signals is an old problem with settled
answers, and the design takes them rather than coining a scale of its own.

**A signal contributes a log-likelihood ratio.** Fellegi & Sunter (1969), with the weights fitted by
expectation-maximisation on unlabelled candidate pairs (Winkler 2000). Each term is `log(m/u)`: the
probability it agrees when the pair is real, over the probability it agrees when the pair is random. The
denominator costs nothing — shuffle the two sides on the same page and measure. The unit is bits of
evidence, so terms add, and a term that says nothing contributes zero rather than whatever weight a
person felt like typing.

**The thresholds come from a target error rate**, not from a plot: the same paper derives two cutoffs
from chosen false-link and false-non-link rates, and the band between them is the "possible" verdict
this design calls `tentative`.

**The assumption that breaks, and that we are already breaking.** Log-ratios add only if the signals are
conditionally independent given the match, and Winkler (2006) lists its violation as the first practical
failure mode. Our own measurements show it plainly: `nearness` and `overlap` score 4.08 and 4.72 bits on
one page and 4.91 and 5.18 on another, moving together everywhere, because both read the same geometry.
Adding them counts one piece of evidence twice and drowns the terms that are genuinely independent.
Correlated signals belong in one term, or the correlation belongs in the model.

**A signal is weighted per page, not globally.** The scale differs by layer and by page — a 44-node
bentolio page and a 546-node Users page do not agree on what a bit of text evidence is worth — and the
fitted `m` and `u` already carry that, because they are measured on the page being paired.

**Agreement across signals re-weights a candidate**, rather than each signal voting alone. The
consistency transform (T-Coffee, Notredame 2000) is the established form: collect the hints every signal
gives, then re-score each pair by how much the _other_ signals support it, and only then decide. For a
multi-layer graph this is the mechanism that makes a candidate supported through two routes worth more
than one supported through one.

**Temperature is a real knob and it has a name.** Entropic regularisation: solve at finite ε and get a
soft, stable correspondence, lower ε only as far as the evidence allows, and stop rather than forcing a
decision (Cuturi 2013). Deterministic annealing lowers it on a schedule; self-annealing (Rangarajan 2000)
removes the schedule by making the update anneal itself. We do not use it today — the solve is hard
assignment at zero temperature — and it is the named upgrade path if the margin band proves too blunt.

**What a confidence number must then survive.** A score is not a probability until it is calibrated, and
with a corpus this small the calibrator has to be two parameters, not a flexible curve: Platt scaling,
fitted leave-one-page-out, with log loss and Brier as the measures — never accuracy, which is optimised
by dishonest probabilities.

Each of these is a `Strategy` in the sense below, with its citation attached, so the thing a term claims
to implement is readable from the term.

## What is ported and what is rebuilt

The plugin this replaces holds about thirteen thousand lines, and most of the argument for rewriting was
about its pairing, not its readers. The split, so nobody rebuilds a solved problem or ports a broken one:

**Ported — the readers.** They turn an external thing into a tree, and doing that again would produce the
same code with new bugs.

| area       | what it solves                                                                               |
| ---------- | -------------------------------------------------------------------------------------------- |
| `figma/`   | the Figma API, its pagination, its node shapes, the fills and effects                        |
| `page/`    | reading a live page: the DOM, the computed styles, the measuring                             |
| `catalog/` | the component walk: modules, frameworks, package resolution, import specifiers               |
| `assets/`  | which nodes are pictures rather than markup, and the fill stack that decides where CSS stops |

**Rebuilt — and already done.** Pairing and checking, because that is where the old design was weak: one
monolithic pairer, prose rules instead of a vocabulary, constants chosen rather than measured, no
benchmark, no stored correspondence, and a rate that counted none of its own false positives.

A port is not a copy. Each reader lands behind the interface this document names, so the thing that
changes is where the data comes from and not what the rest of the plugin sees. A reader that cannot fit
behind its interface is a finding about the interface, and is reported rather than worked around.

## What the app already has

A design tool that only reads Figma can only ever write new markup. The advantage of holding SRC and COM
is that we know what the project **already built**, so the answer to "make a pricing card" can be "you
have a `Card`, it takes these props, it is used in nine places" rather than a tenth hand-rolled one.

That is a question about the app, not about a design, so it is its own tool and takes no design ref:

```ts
type ComponentsInput = {
  readonly named: string | null
  readonly importable: boolean
}

type ComponentsOutput = {
  readonly components: readonly Known[]
  readonly complete: boolean
}

type Known = {
  readonly name: string
  readonly from: string
  readonly props: readonly Prop[]
  readonly used: number
  readonly sites: readonly Ref[]
}
```

`from` is the import specifier a caller would actually write, not a disk path — a component nobody can
import is not available, whatever the file system says. `used` and `sites` come from the COM spine: the
stamps that already record which openings render what, so usage is counted rather than guessed, and a
component used nine times is a stronger recommendation than one used once.

The props are the part that makes it actionable. A name alone tells an agent something exists; the props
tell it whether the thing it wants to build is expressible. A `Card` that takes `title` and `footer`
answers a different question from one taking `children`.

This is also what makes `fom-src` worth having. With a catalog and a design, the pairing can say that
this Figma frame **is** an instance of a component the project already has, which turns a hint from
"build a row with a gap" into "this is your `Card`, with `title` set from the frame's text". The design
side names what to build; the catalog names what to build it from.

What it must not become: a file listing. Every entry is something a caller can import and render today.
A component the walk could not parse is absent and `complete` is false, which is an honest gap, where a
half-parsed entry is a lie an agent will act on.

## A project with no tokens gets a unit, not a pixel

Most projects have no design system. The `Dialect` is empty, the `Resolver` cannot return `token`, and the
guard correctly refuses a raw length — so a spacing hint becomes impossible rather than approximate. That
is the promise working and the product failing at the same time, and it is the common case, not the edge.

The answer is a third path beside token and escape: **propose a unit**.

The unit is **fitted from the design, never chosen by us**. Collect every gap, padding and offset the
frame states, and fit them to a base: the value that explains the most of them as whole multiples, tried
over a small set of candidates, with the residuals reported. A design whose spacings are 4, 8, 12, 16 and
24 has a base of 4 and no residual. One with 5, 13 and 22 has no base worth proposing, and the hint says
so rather than forcing a fit.

What the agent then receives is a multiple and a declaration: the spacing is four units, and the unit is
declared once at the root as a custom property. The project gains a vocabulary it did not have, derived
from its own design rather than from our preset, and every later hint resolves against it — so the
dialect is empty only until the first page is read.

Three things this must not become:

- **Not our scale.** The base is whatever this design uses. A design built on 5 gets 5, and if that is
  what the designer drew then it is what the project means, however much we would have preferred 4.
- **Not silent.** The fit is reported with its residuals, because a base that explains 90% of the
  spacings is a different claim from one that explains all of them, and the agent should be told which it
  has.
- **Not a pixel in disguise.** `4` as a count of units resolves through the declared property. A hint
  that says `16px` because the unit happens to be 4 has thrown away the thing that made it a hint.

Where a design has no fittable base, the relation tiers still hold: the same gap as its siblings, a
fraction of its container, fill. An escape with a stated reason remains the last resort it already is.

## Every algorithm is named, listed and swappable

A term buried inside a function is not a strategy, it is a decision nobody can find. Today a reader
cannot answer "which algorithms are in play", "what else could sit here", or "what happens if I use the
other one" without reading the source, and that defeats the reason pairing was split into four services.

So each slot carries a **named implementation**, and the set of implementations for a slot is
enumerable at runtime:

```ts
type Strategy<A> = {
  readonly id: string
  readonly slot: Slot
  readonly cites: readonly string[]
  readonly use: A
}

type Slot = 'candidates' | 'geometry' | 'text' | 'structure' | 'solve' | 'stabilise'

type Strategies = {
  readonly inSlot: (slot: Slot) => readonly Strategy<unknown>[]
  readonly byId: (id: string) => Strategy<unknown> | null
}
```

`cites` is the paper or source the implementation comes from, carried in the code rather than in a
comment lint would delete. `nwd` cites the Gaussian Wasserstein paper, `iou` cites nothing, `jv` cites
Jonker–Volgenant. A reader asking where an algorithm came from reads the value, and a reader asking what
is available lists the slot.

What this buys, and what it costs if we skip it:

- **A bench run names its strategies.** A `Report` that does not say which implementations produced it
  cannot be compared with another, and the first measurements in this package were taken before this
  existed, so their results record a configuration nobody wrote down.
- **A comparison is a loop, not a rewrite.** Swapping `nwd` for `mpdiou`, or `jv` for `greedy`, is
  selecting a different strategy and re-running, which is the whole thesis of the four-service split.
- **A rejected idea stays visible.** `greedy` remains in the solve slot as the thing optimal assignment
  beat, with the number attached, rather than being deleted and re-argued later.
- **A strategy that is never selected is dead code the gate can see**, which is the honest fate of an
  idea that lost.

The CLI lists them, like everything else here: the slots, their implementations, what each cites, and
which the last run used.

## Storage

`MappingStore` is the only service that persists anything, and it persists to SQLite through the same
machinery the current design plugin already uses (`packages/plugins/design/src/store/check-store.ts` on
`origin/main`), so none of this is new:

- drizzle `sqliteTable` schemas in `src/store/store-schema.ts`
- generated migrations in `src/store/migrations.gen.ts`, applied with `migrate` from
  `drizzle-orm/sqlite-core/effect/session` when the layer is built
- `SqliteClient` from `@effect/sql-sqlite-node`, `makeWithDefaults()` from
  `drizzle-orm/effect-sqlite-node`, exposed as a `Layer` over the `MappingStore` tag
- the file lives at `join(ctx.storage.directory, 'store')`, per project, local to the machine
- `drizzle-orm` and `@effect/sql-sqlite-node`, both already in the catalog

Current state, not history: no runs, rounds or artifacts table. The old plugin had seventeen tables and
most of them recorded history this design does not keep.

### The tables

A design on a route is a target, and edges hang off it. The target carries the text once; everything
below it keys on an integer.

| table      | key                                                                         | holds                                                                                                 |
| ---------- | --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `targets`  | `target_id` integer, unique on `(project, route, design_file, design_node)` | the one place `project`, `route` and the design ref are stored                                        |
| `edges`    | `(target_id, kind, left_key, right_key)`                                    | cardinality, confidence, margin, the reason's tag, `moved_from`, and the standing with its run counts |
| `ballots`  | `(target_id, kind, left_key, candidate_key)`                                | score and won, one row per candidate the solve considered                                             |
| `openings` | `(project, file)`                                                           | the keyed JSX openings as json, and the git tree hash they were read at                               |

Why it is shaped this way:

- **`targets` exists so the text is written once.** A page of 500 nodes would otherwise repeat
  `project`, `route` and the design ref 500 times, in the row and again in the primary-key index.
- **Ballots are rows, not a blob inside `reason`.** The calibration this design depends on asks "at
  margin 0.05 to 0.1, what share of pairs matched truth" — a query over scores. Inside a json column
  that cannot be asked without scanning every row, and calibration is the reason the bench exists.
  `reason` keeps its tag as a column; the vote's evidence lives in `ballots`.
- **The standing lives on the edge**, not in a second table: `matched`, `tentative` and `lost` are the
  same pair in different conditions, and splitting them costs a join on the hottest read.
- **`openings.keys` stays json.** It is read and written whole per file and never queried into.
- **`left_key` and `right_key` need no model columns.** `kind` names both models in order, and
  `EdgeSchema` already refuses an edge whose sides contradict it.

`project` and `tree` follow the convention the current plugin's tables already use, where `tree` is the
git tree hash, so a working tree identifies itself.

### One graph across five layers, walkable from any side

The five models are not two trees with a matcher between them. They are five layers of one artifact, and
the edges are the relations between them. A Figma node, the element it rendered as, the computed style
that element resolved, the stamped key that element carries, and the JSX opening that key names, are
five views of the same thing, and the point of keeping all five is that a question entering from any one
of them reaches the rest.

So `edges` is a relation table, not a matcher's output cache, and the queries it must answer are walks:

- **down a chain:** this Figma node, through its element, to the source line that made it — `fom-dom`
  then `com-dom` reversed then `com-src`
- **backwards:** this JSX opening, out to every Figma node that claims it, which is how a developer asks
  what a line of code is supposed to be
- **sideways:** this element, to its computed style, and to the other elements its Figma node also
  produced, which is the many-to-many case stated as a traversal
- **across a whole layer:** every Figma node with no element at all, or every element no design accounts
  for, which is coverage

A walk crosses edge kinds, so no query is written per kind. `kind` names both models in order, every edge
is stored in that one direction, and a traversal reverses an edge by reading it from the other side
rather than by storing it twice.

Two consequences that constrain the tables above. A node key has to mean the same thing in every edge
that mentions it, or a walk cannot join — which is what the COM spine is for, and why stamping is not an
optimisation. And a walk that crosses three kinds crosses three confidences, so a chain reports the
weakest link it passed through rather than the confidence of its last step; a source line reached through
a thin DOM pair is a thin answer no matter how certain the last hop was.

What this does not become: a materialised cube of every layer against every other. The edges that exist
are the ones a matcher or a stamp produced, most pairs of layers have no direct edge at all, and the
rest are reached by walking. A `fom-cssom` relation is a two-hop walk and never a row.

### The answer is a query, not an object

This is the architecture, not a storage detail. **Pairing writes to the database; every tool response is
computed by querying it.** `design_get` and `design_check` do not hold a mapping in memory and serialize
it — they run queries and shape the rows into hints. A `Mapping` is what one solve produced and handed
to the store, not the thing the product reads from.

That inverts where the work happens, and it is the point:

- **A tool call that pairs nothing is a query.** The second call on an unchanged page does no matching
  at all; it reads rows. Matching runs when the inputs moved, and the rest of the time the answer is a
  `SELECT`.
- **A region is a `WHERE`.** `design_check` on the header reads the edges under one anchor instead of
  recomputing a page and filtering in memory.
- **Comparing two runs is a query**, because a write records the revision it belongs to. The flips this
  design exists to prevent become a count over two revisions. The bench measures them today by diffing
  two in-memory mappings only because nothing is stored yet.
- **Calibration is a query.** "At margin 0.05 to 0.1, what share of pairs matched truth" is a `GROUP BY`
  over `ballots`, which is why ballots are rows.

**The predicate language is CEL, the one `conciv logs` already takes.** Not a new surface: the same
`@marcbachmann/cel-js` evaluator, the same convention that a row missing a field the predicate reads does
not match, and the same companions beside it — `--since`, `--until`, `--grep`, `--sort`, `--limit`. A
predicate reads the columns named above:

```
kind == "fom-dom" && margin < 0.2
reason == "vote" && confidence > 0.9 && has(moved_from)
won == false && score > 0.8
```

Two things follow for the tables. A row carries the columns a predicate would name instead of burying
them in json, and nothing the product needs to ask requires parsing a blob first.

**The CLI reads the same database with the same predicates.** Every question the agent's response is
computed from is one a person can ask at a terminal, with no plugin running: why these two paired, what
the losing candidates scored, which pairs are thin on this page, what moved since the last revision. A
matcher whose decisions can only be inspected by re-running it is one nobody can debug, and that is the
state the previous attempt was in — today's diagnosis of one bad page needed throwaway scripts, which is
the symptom.

The queries this shape is cut for: every edge for a target (the read that opens `design_get` and
`design_check`), the edges under one anchor (a region check, and the write after a re-pair), the openings
for one file (the identity carry), the calibration query over `ballots`, the drift pass re-scoring
persisted edges cold, and the revision comparison behind the flip count. A reader needing a seventh may
move this; nothing above is load-bearing beyond `MappingStore`'s four methods.

Anything a person chooses rather than the engine derives does not belong here: per
`packages/plugins/AGENTS.md`, a plugin's saved state goes through the browser part's
`ctx.storage.store(key, {schema, initial, scope})`.

The `Catalog` and `Vocabulary` caches are derived data keyed by fingerprint and are not tables; they are
rebuilt when the fingerprint moves.

## Spans and lines, so a run is queryable before it is stored

The store answers what the pairing _concluded_. The log answers what it _did_, and the two are asked
together: a page scored badly is a row in the store and a unit in evlog, and the question "why did this
page take four seconds and pair nothing" belongs to the second.

So every service in this document runs inside a span, and the spans nest the way the work does. A pair
is one unit with `candidates`, `score`, `solve` and `stabilise` beneath it, and a reader can see where a
page's time went without instrumenting anything a second time.

A span carries the numbers a predicate would filter on: the node counts of both sides, the candidates
kept and dropped, the shift and scale geometry was read against, the edges produced, and how many of
them came back `tentative` or `orphan`. These are the same quantities the bench reports, so a run that
was never benched can still be read.

Logging follows `docs/agents/logging.md` exactly, with no exception for this package: a plugin uses `Log`
from its plugin API, never `@internal/log` directly, and never `Effect.log*`, `Effect.annotateLogs`,
`Effect.withLogSpan` or `console.*`. The browser part of this plugin uses `ctx.log`; the engine part
takes the logger the engine hands it.

What is worth a line, and what is not: a line per page, not per node — a 500-node page that logs each
pair is noise that hides the one line that mattered. A pair that abstains is a field on the page's line,
not a line of its own. A log line is for a thing a person would want to see without asking; everything a
person would only want _after_ asking is a row in the store, reachable by predicate.

The two surfaces take the same predicate language, so the same CEL expression shape reads both, and a
question that starts in the logs ("which page was slow") continues in the store ("and what did it pair")
without changing tools.

## What is left to the builder

- The fields of `FomNode`, `DomNode`, `CssomNode`, `SrcNode`, `ComNode` and `Tolerances`.
- Which terms `Scorer` exposes beyond overlap, text, parent containment, kind and name.
- The column types behind the tables named in "Storage".
- The recoverability of each `DesignError` case.
- Which `Solver` ships first. The interface admits greedy, optimal assignment and edge cover without
  change; the bench decides, and the decision is reversible by a Layer.
- Provisional constants (`Band`, `RefusalPrice`, deadline defaults) ship named in one file. They are
  calibrated against the labelled corpus in the `design-driver-journal` repository, which is not in
  this workspace and has to be fetched for that step.

## Decisions taken against the research

Three architectural choices were contested by the literature and are settled here, with the argument
recorded so that a later reader can reopen them on evidence rather than taste.

**The mapping is stored and repaired, not derived.** The alternative — hash both trees and re-match
only what changed — is attractive because a cache cannot drift, while a store can. It fails on
soundness: assignment is globally coupled, so a node appearing inside a changed subtree can be the
rightful partner of a node matched inside an unchanged one, and a local re-match never looks there.
Widening the re-match until it is sound turns it back into a full solve. Reuse keyed on a subtree
digest also makes two identical subtrees interchangeable, which is the collision this design spends
effort avoiding everywhere else. The store's own failure — a pair outliving its evidence — is
bounded and detectable by the cold re-score above. The flapping it prevents is neither.

**A single objective stating feature cost plus structural distortion is the correct reading of the
problem, and is not adopted as the solver.** It is non-convex: the answer depends on where the search
started, which is the requirement inverted. Its structural term is also dense and all-pairs, and a
dense coupling is the regime where small perturbations reorder near-equal solutions; local terms over
the tree are not. The decomposition survives as the shape of our scoring — attribute terms plus local
structural terms — without the optimiser. It is reopened if a linear scorer plateaus on pages whose
signal is structural, and then only if it closes the gap without worsening the flip count.

**Confidence is a margin, not a message-passing marginal.** Treating the match as inference over a
factor graph yields per-pair confidence and an instability alarm for free, and is the named upgrade
path. It is not adopted now because an exact solver plus the margin test detects the same
degeneracy with less code and a library we already have. The trigger to revisit is a term that a
linear cost cannot express.

## Open questions

None blocking. Decided during design: zod is the law; the old plugin stays until parity; the
interfaces change is done when the schema's refusals are tested; container queries are the default
stance with a viewport fallback; the catalog stays inside SRC; decorative placement uses percentages
before `escape`.
