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

| model                     | key                   | holds                                                                                    | read by       |
| ------------------------- | --------------------- | ---------------------------------------------------------------------------------------- | ------------- |
| COM — Conciv Object Model | stamp key             | project id, session id, page id, route, call site, instance, fingerprint                 | `ComReader`   |
| FOM — Figma Object Model  | Figma node id         | design tree: boxes, text, fills, auto-layout, variables, variants                        | `FomReader`   |
| DOM                       | walk order, per width | tag, box, text, children, image marks, role and label                                    | `DomReader`   |
| CSSOM                     | declaration           | winning declarations, authored form, custom properties, cascade order, container context | `CssomReader` |
| SRC                       | `file:line:column`    | call site, the component it instantiates, props shape                                    | `SrcReader`   |

No model is the spine. A spine is a projection, chosen per read.

The repo's component catalog stays inside SRC rather than becoming a sixth model: it is the same
evidence (`file:line:column` and what is rendered there), aggregated. If a second consumer appears
that needs the catalog without SRC, it earns its own model then.

## Shared types

```ts
type Tree<N> = {readonly root: N; readonly byKey: Readonly<Record<string, N>>}

type Fingerprint = string & {readonly brand: unique symbol}

type Identified = {readonly key: string; readonly fingerprint: Fingerprint | null}

type Hashed = {readonly hash: string}

type Deadline = {readonly ms: number}

type Partial<A> = {readonly value: A; readonly complete: boolean; readonly pending: readonly Ref[]}
```

Every node is `Identified`: it carries an identity and a fingerprint, and they are not the same
field. `key` is the identity the tree is indexed by, minted by each reader from its own native key.
`fingerprint` is a digest of exactly the content that reader can see at that node, and nothing below
it, so it changes when the node changes and stays put when the node only moves. A reader that cannot
see content says `null` rather than reusing the identity, and `null` is read as "cannot be shown to
be fresh", never as "unchanged".

`hash` belongs to machines, not to nodes: it is carried on every machine's input and output, and a
machine compares the incoming hash with `previous` and returns `previous` when they are equal. The
hash is data, never a separate parameter.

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
`Solver`, `Stabiliser`, `Collapser`, `Resolver`, `MappingStore`, `Anchor`, `Judge`, `Bench`. Browser (reached over the plugin rpc): `Measurer`,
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

type Judge = {
readonly verdict: (input: {readonly deltas: readonly Delta[]; readonly coverage: Coverage}) => Verdict
}

type Verdict = 'unbuilt' | 'partial' | 'done'

````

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
  unread: UnreadSchema.nullable(), // the facts the design read could not reach, and why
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
  unread: UnreadSchema.nullable(), // the facts the design read could not reach, and why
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

**A settled target is invalidated by fingerprints, never by keys.** A mapping records the
fingerprints of the nodes it stood on, counted, and is read back only while every one of them is
still present, at least as many times, somewhere in the trees as they are read now. That is a
containment test, not an equality one, and it is what makes the three cases come out right: a node
whose content changed takes its fingerprint out of the page and the target is paired again; a node
that only moved in document order carries the same fingerprint under a new key and is left alone; an
inserted sibling adds a fingerprint without removing one, so its neighbours are not disturbed even
where the reader keys by walk order and every key after the insertion shifts. Counting matters:
without it, an edit to one of two identical siblings would hide behind the other.

Identity still has its own work, which is to say which node is which when the pairing is repaired.
It is not asked to say what changed, because a key that is a walk index answers that question wrong
in both directions — silent on an edit, and loud on an insertion that changed nothing.

The recorded fingerprints are the whole target's, so the unit that is paired again is still the
target rather than the single node. A node that merely moved costs nothing because it invalidates
nothing; narrowing the re-pair to the stale subtree is the next step, and it needs the fingerprints
kept per node rather than per mapping.

A fingerprint is a digest, so two different contents can collide. It is sized for a cache, not for a
signature: a collision loses one re-pair, and nothing in the product trusts a fingerprint to prove
that two nodes are the same thing — that is what an edge and its reason are for.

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
geometry within one rendering. It does not determine how anything responds to width. Fixed, filled,
proportional and clamped all reproduce the same frame exactly and disagree everywhere else, so a
sizing hint from one frame is a guess from a stated prior and is labelled as one.

Two frames at different widths make sizing an inference. Three separate proportional growth from a
clamp. Structural changes — a direction swap, a wrap, something hidden — never become inferences at
all: each one is observed in a supplied frame or asked for, because no number of frames on one side
of a breakpoint reveals it.

The prior that fills the gap is named, not hidden: flow over absolute placement, one gap over many
margins, padding on the container over margins on the children, and the project's own spacing scale
over an arbitrary number.

An inferred rule is checked by rendering it. A hint is emitted after its constraint has been laid out
in a real engine and the result compared against the frame it came from; a hint that was never
re-rendered is a guess wearing the costume of a measurement.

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
reason == "vote" && confidence > 0.9 && has(movedFrom)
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

## Reading the real page, and the real design

The two readers the plugin ships today are the benchmark's. `corpusDesignSourceLayer` and
`corpusMeasurerLayer` read nine labelled pages from a directory on disk, and the CSSOM they return is
fabricated empty. That is why `design_check` returns no hints: there are no declarations in its input
for a delta to be computed from. The corpus stays, as the pairing answer key and nothing else; it is
never the product's reader.

### The corpus is the instrument, not the source

The corpus holds 2371 hand-labelled gold links. It is the only thing that can say whether the pairer
is right, and it keeps that job: the bench scores against it, and a regression in the pairing rate is
a failing gate. It cannot score the check — its labels are pairs, not deltas; nothing in it says a gap
is wrong by four pixels. So the check is answered against a real page from the start, and the corpus
never answers for it.

### A measurer has two backends behind one tag

`Measurer` stays one tag with one `read`. Two Layers satisfy it, and which one is built is a property
of where the page is, never of the caller:

- **In the user's own browser**, with no CDP. The reader runs inside the page. `DomReader` and
  `CssomReader` are already function types over an `HTMLElement`; they gain implementations that walk
  the live document, read `getComputedStyle` for the declared properties the hint kinds name, and hash
  each node. The engine reaches them the way the viewport plugin reaches its runtime: a runtime module
  injected through `ctx.bundler` as a virtual module, registering a page operation, called from the
  engine with `ctx.rpc(PageDefinition).operate({sessionId, tabId, name, input, reading: true})`.
- **In a headless browser an agent drives**, where CDP is available: real device metrics, device pixel
  ratio, user agent and touch. It answers the same `read` with the same `Measured[]`.

A width the page cannot be shown at is not measured and not guessed: it comes back in `pending`, and
`complete` is false. Asking for several widths is several measurements, and the answer says which ones
it got.

### What the measurer must return for the check to work

`Measured` already carries `{width, dom, cssom}`. The CSSOM is the part that is missing today, and it
is the part the check runs on. Each `CssomNode` carries the declarations behind the hint kinds the
design names — the box properties (`gap`, `padding`, `margin`), the flow properties, size and
constraint properties, and the paint and typography properties the delta model compares — plus the
container context, so a container query is read as one. A property the page does not declare is absent,
never zero: the difference between "declared 0" and "not declared" is what tells an escape from a
default.

### The design source reads Figma, and it is a port

`DesignSource` returns `Tree<FomNode>` for a design ref. The old plugin already solved this in
`packages/plugins/design/src/figma/`: the REST client and key handling (`figma-api.ts`, `figma-key.ts`),
and the extraction of geometry, paint, flow and marks (`facts-machine.ts`, `tree-machine.ts`,
`structure-machine.ts`). Those are ported, not rebuilt. The schemas are rewritten from Effect `Schema`
to zod, because in this package zod is the law and it validates at the boundary where the API answer
enters, once. `FomNode` already states `sizing` and `constraints`, which Figma declares, so a fill hint
rests on a declaration rather than a guess.

### What this makes true

With both readers real, `design_check` compares a measured region against the design it was built from
and returns deltas and hints, and a region reports `done` because its layout agrees, not because its
input was empty.

## A project's vocabulary is read from what it runs, not from what it configures

The first real run found no spacing token in a Tailwind v4 project and degraded every amount to a raw
pixel. The cause is general, not a Tailwind detail: `projectVocabulary` globs `**/*.css` in the project
and excludes `node_modules`, so it sees only the stylesheets the project authored by hand. The example's
own CSS declares colours and a font and no spacing at all; its spacing scale arrives through
`@import 'tailwindcss'` and is emitted by the build as `--spacing` plus utilities like
`.gap-4 { gap: calc(var(--spacing) * 4) }`. The vocabulary did not exist until the toolchain ran.

Reading each toolchain's configuration does not generalise. Tailwind v3 states its scale in a JS config,
v4 in CSS `@theme`, UnoCSS in a TS config with presets that compute values, Panda and Vanilla Extract in
build-time TS, and a plain project in hand-written custom properties. Supporting them means a reader per
tool, each executing project code to learn a number, and each wrong the moment the tool changes.

**The page is the vocabulary.** Whatever the toolchain, by the time the page runs its tokens are CSS: a
custom property with a value, or a class whose rule sets a declaration. We already read the page's
stylesheets to build the CSSOM, so the vocabulary is harvested from the same pass, and it is correct for
every toolchain by construction because it reads the output rather than the intent.

### Two harvests

**Named values.** Custom properties declared on a root scope (`:root`, `:host`, `html`) with their
values, carrying the condition they were declared under. This covers hand-written tokens, Tailwind v4's
`@theme` output, shadcn's variables, and anything that compiles to custom properties.

**Utility classes.** A rule whose selector is a single class and whose body sets one declaration is a
utility: `.gap-4 { gap: calc(var(--spacing) * 4) }`. Harvesting those gives the writable form in projects
where the value never becomes a named token — Tailwind v3, UnoCSS, Bootstrap. The class is what the
codebase writes, so the class is what a hint must propose.

### Classification is by use, not by name

Today a token is spacing because its name matches `(space|spacing|gap|pad|…)`. That misses `--sp-1`,
`--s4` and `--rhythm`, and miscounts `--sizes-icon`. It is also the same mistake the matcher already
refuses elsewhere: judging a thing by its label instead of its evidence.

A token is a spacing token because the project **uses** it as one. `gap: var(--space-4)` and
`.gap-4 { gap: … }` both say so, and both are visible in the rules we already walk. The same evidence
classifies colour, radius and typography. A token used in two roles belongs to both; a token used in none
is not vocabulary, it is a variable.

### A token's value belongs to its condition

A custom property redeclared under `@media (prefers-color-scheme: dark)` or `:root[data-theme="dark"]`
has one value per condition, and the resolver must compare against the condition the measurement was
taken under. Matching a design value against the union of light and dark values is how a token gets
chosen whose active value is not the value that matched.

### What the page cannot show is not a gap

Utility CSS is tree-shaken, so a page carries only the utilities it uses. That is the right scope: a hint
proposes what the project demonstrably writes, not what it could theoretically express. An amount with no
token behind it falls to the unit fit that already exists, and then to an escape — unchanged.

Two limits are real and are reported rather than hidden. A cross-origin stylesheet cannot be read, so its
tokens are absent; the measurement already distinguishes absent from zero. And a page measured before its
styles load has no vocabulary, which is a reason to answer `pending`, never to answer "no token".

### The bundler is the source

Harvesting from the page reads the output, which is right, but it reads it late and partially. The same
output passes through our own bundler first: `ctx.bundler.transform(code, id)` hands us every CSS module
as the pipeline processes it. We parse it with the postcss this package already depends on, accumulate
the two harvests, and return the code untouched — an observer, not a transform.

There is no second environment to cover. conciv is itself the bundler plugin the project installs, so
wherever this plugin runs, our bundler ran first — the agent-driven headless browser included, since it
drives the user's own app on the same dev server. The vocabulary is therefore read once, at build, and
the page is measured for geometry and declarations only.

Read there, the vocabulary is better in four ways. It is the whole app's CSS rather than the slice one
page happened to pull in. It is immune to the cross-origin limit, because we hold the source text. It
costs nothing at measure time, which matters for a measurer that already walks every rule against every
node. And it carries what the page has thrown away: the authored form, so a token is reported with the
file and line that declares it.

The one case it cannot see is a style injected at runtime by CSS-in-JS, which never passes through the
CSS pipeline. That is left unhandled until a project needs it, rather than paid for in advance by a
second source.

**One ordering risk decides whether this works at all.** Our transform must run after the toolchain has
generated its CSS. Observing `@import 'tailwindcss'` before Tailwind expands it yields nothing, and the
plugin API's `bundler.transform` states no ordering. The first thing to establish is what our hook
actually receives for a Tailwind v4 and an UnoCSS project; if it is the unexpanded source, this source
needs an ordering guarantee from the plugin API before it is worth building.

## Figma has a second door, and it is the one Figma intends

The REST API is not the only way in. The Figma desktop app runs a Dev Mode MCP server on
`http://127.0.0.1:3845/mcp`, and it is a different proposition from the REST file endpoint in three ways
that matter to us.

It costs nothing. The REST file endpoints are rate limited per file and, under load, per account: an
afternoon of ordinary development exhausted them, and both `/nodes` and the cheap `?depth=1` probe
answered 429 for files that had never been read. The local server has no such limit and needs no
personal access token, because it speaks to the document the user already has open.

It names the design's own tokens. `get_variable_defs` answers with the vocabulary the designer wrote —
`Padding/16px: 16`, `font/size/sm: 14`, `radius/radius-999: 999`, `shadow/xs` as a real effect. Our FOM
carries `variables` as opaque alias ids and throws the names away, so today a design that says
"Padding/16px" reaches the agent as the number 16. With both vocabularies in hand the ladder reads from
both ends: the design calls this `Padding/16px`, the project writes it `gap-4`, and the hint can say so.

It is the surface Figma supports for design-to-code, so it tracks what Figma means rather than what the
file format happens to expose.

It does not replace the REST source. `get_metadata` answers geometry and names as XML, not the node
facts a FOM needs — no auto-layout, sizing, constraints, fills or typography — so a FOM built from it
needs `get_design_context` and a reader of its own. It also requires the desktop app to be running with
the file open, which an agent on a server does not have.

So it is a second `DesignSource` Layer, chosen when it is there, with REST as the fallback — the same
shape as the two measurer backends. The first thing it should carry across is the variable names, since
that is the half of the ladder we are missing and no amount of CSS harvesting can supply it.

## The desktop server's three tools do not fail together

Measured against the running Dev Mode server: `get_metadata` and `get_variable_defs` answer in under a
second, every time. `get_design_context` answered once in 1.2 seconds and then stopped answering at all
for the same node, on the same document, for minutes. It is the tool that generates code, and its
behaviour depends on app state we neither see nor control.

Today a design read asks for all three and fails the whole read when the third does not answer, falling
back to the REST API — which spends the rate limit the desktop server exists to avoid. That is the wrong
shape: it trades a certain cost for an uncertain one, and it throws away two answers that did arrive.

A read should degrade instead. Structure, kinds, names and geometry come from `get_metadata`; the
design's own token names come from `get_variable_defs`; and `get_design_context` supplies auto-layout,
fills, text and typography. When the third does not answer, the first two still make a FOM tree whose
layout facts are **absent rather than wrong** — the same rule the page readers follow — and the answer
says which facts are missing and why. Falling back to REST stays available, but as a decision the caller
can see, not as the automatic consequence of one slow tool.

The read carries that on the tree, as `Tree.unread`: the facts the code tool would have supplied
(`text`, `fills`, `autoLayout`) and the reason they are absent. `design_get` and `design_check` pass it
through as `unread`, so a caller tells a design with no auto-layout from a design we could not read it
for. It is not folded into `complete` or `pending`, which speak for the pairing and the page
measurement, not for the design read.

## Figma has a third door, and it is the one the editor itself uses

The desktop server has a ceiling. Measured on a working afternoon it answered `get_metadata` with
`Rate limit exceeded, please try again tomorrow` — a daily cap, not a per-minute one, and it ends a
day's work rather than slowing it. The REST API has its own limit and needs a personal access token,
which expires. Two doors, both metered.

The editor is a third. Figma's web app installs its plugin API on the page: `window.figma` carries
`getNodeById`, `currentPage`, `root`, `fileKey`, `variables` and `mixed` — the documented surface a
plugin gets, reachable from the page without a plugin, without a token, and without the Dev Mode server.
Measured against a real file it answers in full: for the Pricing 01 desktop frame, 111 nodes, with
`characters` and typography on 26 of them, `fills` on 36, `layoutMode` and padding on 63,
`boundVariables` on 33 and `constraints` on all 111. Those are exactly the facts `get_design_context`
withholds when it goes quiet.

It reads through the API Figma documents, so it tracks what Figma means, not what a file format happens
to expose. What it is not is supported _at that location_: the plugin API is specified inside a plugin
sandbox, and finding it on the top window is an implementation detail Figma may withdraw. That is the
trade — no meter, no token, against a surface with no compatibility promise.

Two facts constrain the shape, both measured rather than assumed. The editor will not boot headless:
in a headless browser `window.figma` stayed `undefined` for two minutes, and appeared at once when the
same profile ran with a real rendering context. And it needs a signed-in session, which lives in a
browser profile directory and is a credential: never logged, never committed, and configurable.

So it is a third `DesignSource`, opt-in behind `figmaBrowser`, the same way the desktop server is opt-in
behind `figmaDesktopServer`. A browser is not a design concept, so it does not belong in the source: the
source depends on a `FigmaBrowser` tag whose one method answers a `FigmaNodesDocument` for a file and a
node, and the driver lives only in that tag's Layer. The suite provides a fake Layer, as it does for
every other service here, so the source is tested without a browser.

The document it answers is the shape the REST reader already parses, so nothing downstream changes: the
FOM builder, the pairing and the hints do not learn that a third door exists. A browser is expensive to
open, so one context is held for the plugin's life in a `Scope` and reused across reads, rather than
paid for per design.

Signing in belongs to the source, not to the person running it. The window the source opens is the
window the sign-in happens in: a profile with no session is sent to Figma's sign-in page, because the
editor renders a public file to an anonymous viewer without ever redirecting, and a read that waited for
a redirect would wait for something that never comes. A session is read from the profile's
`__Host-figma.authn` cookie, which is what distinguishes the two states; the page it happens to be
showing is not.

What the read does not do is wait there. A sign-in takes as long as a person takes, and a tool call has
a budget that the page measurement has to come out of: holding the read open until someone signs in
spends that budget and settles nothing, which is the same mistake as letting one slow Figma tool spend
the whole read. So the window is opened on the sign-in page and left open, and the read fails at once
with `FIGMA_SIGN_IN` — which names the profile and says to call again. The context is held for the
plugin's life, so the next call reuses that same window, by then signed in, with a full budget.

## A page is scored against a design, and nothing judges it

There was a `judge` in `check/`, and under it `judgeAsked` answered `violated` without comparing
anything. Every `pad`, `gap`, `fill` and `align` hint was a violation by construction, so a region
carrying any of them read `broken` whatever the page did. A section with 80px of padding, against a
design asking for 80px, was reported as a violation. Only `flow` and `escape` ever compared, which is
why they were the only kinds that could come back honoured.

The concept is gone. There is one concept, the scorer, and it reads the measured tolerances that were
derived from the research rather than inventing a rule at the call site.

What it must not do is compare pixels, and the research is specific about why. Spacing has no pixel
budget: only relative distances carry grouping (Kubovy & Wagemans), so a spacing change matters **iff it
flips which grouping wins**, which is a pass or a fail with no constant in it, and a container's border
outranks any spacing inside it (Palmer's common region). Position is two regimes rather than one number:
edges meant to line up are a vernier task at about a pixel, and an element placed against a reference
some distance away tolerates a few percent of that distance (Weber, after Westheimer). Colour is ΔE00
against a just-noticeable difference, not an RGB distance. The channels are ordered tightest to loosest
— position, length, angle, area, colour (Cleveland & McGill) — and the comparison is asymmetric, because
a thing the design has and the build lacks is not the same as a thing the build adds (Tversky). Nothing
is reported at all unless its expected number of false alarms under a random-layout null is below one
(the a-contrario principle), which is the one parameter in the whole arrangement.

So the shape is two layers. The scorer reads a tree of raw facts: per paired node, per channel, what the
design states and what the page measured, in whatever units the channel is natural in. Pixels live
there, and they stay there. What the agent receives is rendered from the result, in the project's own
vocabulary — `py-20`, `gap-6`, a sentence naming what disagrees — and carries no pixel, because a pixel
is not a thing an agent can act on in a codebase that writes tokens.

That also retires the single word verdict as the headline. A comparison is a decomposition, not a
judgement: what the design has and the build is missing, what the build adds, and how far apart the
paired things are, each reported in its own channel. GOSPA is the model for that decomposition, though
as the research notes it is an evaluation instrument first, so the harness uses it whole and the tool
surface reports the parts the agent can act on.

## A run records what it saw, in the store, or it did not happen

The pairing half of this plugin already keeps its reasoning. `edges` holds a row per design node with
the standing, the confidence, the margin and the reason; `ballots` holds a row per candidate the solve
_considered_, with its score and its terms, won or lost. `design_query` reads both through CEL. That is
the right instinct and it is already paid for: a pairing can be asked why afterwards, not only watched
while it happens.

The scoring half keeps nothing, and neither does the run. So a caller can ask why two nodes paired, and
cannot ask why a difference was reported, or under which settings. The knobs make that worse rather
than better: four strategy slots and a dozen tolerances mean a result is meaningless without the
configuration that produced it, and a sweep that cannot be compared afterwards taught nobody anything.

So a run is a row, in the same store, next to the rows it explains. It carries what it resolved rather
than what it defaulted to: every strategy slot by name, every tolerance by value, the design and a hash
of it, the page and the widths, what paired, what agreed and what differed per channel, what was
reported, how long each stage took, and who drove it. The harness is then a reader of product data, not
a second pipeline with its own private notebook — and the same query surface serves both the agent
asking about one page and us asking which configuration was better across fifty.

This is not instrumentation added afterwards for an experiment. A tool that cannot say what it did is
one we have to re-run to learn anything from, and re-running is how we ended up tuning behaviour with
no way to tell whether a change helped.

The row does not copy the engine's log. The engine already records the sequence of a run, its stages as
spans, and the plugin's own lines nested under the call that made them, all queryable. What it cannot
answer is which strategy sat in each slot and which tolerance values were actually resolved, because
nothing logs them. So the row carries those, the per-channel counts, a hash of the design it read — and
the trace id, which is the seam. The run row joins to the edges and ballots it explains; the trace id
reaches the same run's timeline in the engine's log.

That is two queries rather than one join, deliberately. A plugin does not open the engine's database:
the boundary here is the plugin API, and a real join across the two would want an engine-side surface
that does not exist yet. Two hops cost a caller one extra question and cost the architecture nothing.

## The page has no identity of its own, and the bundler already knows it

A node in this plugin's five models is named by a key, and four of the five keys are real. A `fom` node
takes the Figma node id. A `src` node takes its site. A `com` node takes the key the bundler minted for
the JSX opening that rendered it. A `dom` node takes `String(index)` — the position of the element in
the walk that measured it — and so does the `cssom` node projected from it.

That is not a weak key, it is the absence of one. A `dom` tree is built fresh by every measurement and
carries nothing the previous measurement could recognise, so a positional key is the only thing a reader
can mint from the page alone. The research names this exact mistake: positional memo keys lose identity
precisely when the list is edited (`identity-stability.md`, via `docs/research/shortlist.md`). Insert one
element near the top of the document and every stored edge below it points at its neighbour, silently,
with no error and a plausible-looking verdict.

It is already load-bearing. `design_check` reads the stored pairing back and measures the page again, so
the keys written by one call are matched against the keys minted by the next. They agree only while the
document is byte-identical, which is exactly the condition the differential thesis test breaks on
purpose.

### Identity is borrowed from the stamp, not minted at measure time

The page does not have to answer this question, because the bundler already answered it. The stamping
runs as a bundler transform, on every module the dev server serves, so a changed file is re-stamped by
the same HMR pass that reloads it; nothing globs the source and nothing watches it twice. Every opening
in a module that still has JSX is stamped with `data-conciv-key` and `data-conciv-site`, a component
opening as well as a host element. A component's props are not DOM attributes, so a component opening's
stamp reaches the page only where the component forwards unknown props to its root element, which is what
the kit components do; a component that keeps them renders nothing extra and its element falls back to the
path. Where a forwarded stamp reaches an element the stamping already gave a stamp of its own, the
element's own stamp wins: the transform writes its attributes after every attribute the opening carries,
the spread included, and of two identical attributes JSX takes the last. The key is
carried across an edit rather than recomputed: `carryKeys`
aligns the file's previous openings against its new ones, by text and then by tag, hands each surviving
opening the key it already had, and remints only where a key would be taken twice, which is a copy. The
remint is reported, not silent.

So:

- a `dom` node whose element carries a stamp takes that stamp's instance as its key, where an instance
  is told from its repeats by the list key the framework already requires to be stable
- a `dom` node with no stamp takes a path under its nearest stamped ancestor, which `readStamps` already
  records
- a `cssom` node keeps taking its key from the `dom` node it projects
- no reader mints a key from a counter

An unstamped node is a text wrapper or the internal markup of a pre-compiled dependency, whose JSX was
lowered to calls before we ever saw it, so there is no opening left to stamp. This project's own markup is
covered at any depth.

**The residue is not small, and a path key does not survive an edit.** Measured on the real page, the
store holds 313 `fom-dom` edges against 105 stamped elements, so most paired page nodes are named by a
path and not by a stamp. A path is positional by construction: an unstamped element inserted above an
unstamped node moves every stored edge below it onto its neighbour. Nothing currently catches that. The
key still exists, so the guard that refuses a stored mapping whose keys are unknown is satisfied, and an
insertion only adds fingerprints, so the check for moved content stays quiet. The page is then answered
from a mapping that names the wrong elements — which is the fault this whole change exists to remove,
surviving in the half of the page the stamp does not reach.

**This is a defect, not a limit.** A tool that answers about the wrong element is wrong, and calling the
condition a boundary of the design would be dressing a bug as a decision. It is recorded here, and the
test that currently asserts the silent follow is recording it too — that test states what the code does
today, and it is to be flipped to the correct behaviour, not kept.

It is fixed with the node tables, and that is a dependency rather than a deferral: catching it needs the
fingerprint of the node a run actually paired, and there is nowhere to keep one until an observation is a
row. Once there is, the staleness guard compares the stored fingerprint against the one now at that key
and sends the page back to pairing, which is what every other staleness path in this plugin already does.

Stamping component openings shrinks that residue rather than ending it: prop forwarding reaches a
dependency's root element but not its inside, and a component that does not forward leaves its element
unstamped. What is left is the inside of a pre-compiled dependency, which has no opening to stamp;
assigning keys to that remainder at measure time from the stamped ancestor is unbuilt, and is not needed
to stop answering wrongly.

**The position is already stamped, and it is the current one.** `data-conciv-site` carries
`file:line:column`, written by the same transform that writes the key, so the element on the page names
the opening that rendered it and where that opening is now. The transform runs again on every edit, so
the attribute is never stale; what it is not is _historical_ — it says where the opening is in the build
being served, not where it was when a stored edge was written. The stored row is the right home for the
position a past run saw, and the attribute is the right source for the position a caller should act on
now. Both exist, and neither replaces the other.

### What this makes true

A stored edge survives an edit, by construction rather than by search. Where it does not survive — a
remint — the plugin knows which opening, which key was copied, and which key was minted, because the
transform that changed the file produced that record. This is the generation log the research calls the
cheapest possible correspondence: where our own tooling produced the code, the match is a byproduct, and
a matcher is needed only for the regions nothing logged.

It also removes a piece of work this design would otherwise owe. A selector bundle with an ordered
re-anchor cascade — structural path, subtree hash, text quote, nearest named ancestor — is the right
answer when two unknown trees must be reconciled after the fact. We are not in that position on the code
side: we author the identity and we observe every edit that touches it. The bundle stays unbuilt until
something unlogged needs it, and the design side is where it will be needed first, since a Figma id does
not survive a copy or a detach.

## The answer ends at a file position, or the agent cannot act on it

What the tools return today is a hint and a set of refs, and a ref is a model and a key. The hint is
good: it is resolved through the project's own vocabulary, so it says `gap-8` and the token behind it,
not a pixel count. It says what to write. It cannot say where.

The chain to where is five edges long and four of its links are built and discarded:

| step                         | edge      | what it adds                                    |
| ---------------------------- | --------- | ----------------------------------------------- |
| the design states a fact     | —         | the fact                                        |
| to the rendered element      | `fom-dom` | which box on the page departs from it           |
| to the authored opening      | `com-dom` | which JSX opening rendered that box             |
| to the component             | `com-src` | which component it is, and what props it takes  |
| design intent to a component | `fom-src` | which component to use where none is placed yet |

Seven edge kinds are declared and one is persisted. `com-dom` and `com-src` are minted on every run by
the identity trees and dropped; `fom-src` pairs a design node to a component by name and is dropped.
`KeyedOpening` drops the `line` and `column` that `Opening` carries, so even a complete chain lands on a
file rather than a position. And the output schemas have no field to put a position in.

So the deltas a run reports carry where they land:

- the file, line and column of the opening that rendered the element
- the component, and the props it accepts
- the authored form to write, which the vocabulary already resolves

A caller that is handed `gap-8` and a design node id has to find the element itself, which is the work
the plugin exists to have already done.

## The store holds the tree it reasons about

The store records conclusions about nodes it never stored. `edges.left_key` and `edges.right_key` are
foreign keys to nothing; there is no table of nodes for any of the five models, and the only real
relation in the file is `edges.target_id`. A run can be read back as long as the page it measured still
exists in the exact shape it had, and not after.

A node is a row, in the same store — but a node and a _sighting_ of a node are not the same row, and
conflating them is what makes a stored edge perishable. A design node exists across builds; what it
looked like at 1280 pixels in one build is one observation of it. So:

| table          | key                                  | holds                                                                             |
| -------------- | ------------------------------------ | --------------------------------------------------------------------------------- |
| `objects`      | `(target_id, model, key)`            | the conciv object id, the model, the natural key, when it was first and last seen |
| `observations` | `(object_id, revision, observation)` | parent, tag or name, box, text, fingerprint, canonical unit; the rest as json     |
| `runs`         | `(target_id, revision, observation)` | the settings it used, the per-stage timings and the trace id                      |
| `settings`     | a digest of its own contents         | the resolved strategies, the channel order and every tolerance, stored once       |

**A conciv object id is derived, not minted.** Each model already has a stable natural key — a Figma node
id, a stamp instance, a site, a path under a stamp — and the object id is that key given an identity of
its own, so it resolves without a lookup and means the same thing in every table. The natural key stays
as a column beside it rather than only behind the join: this document promises that a person can read
this database at a terminal with the same predicates the product uses, and `kind == "fom-dom" && margin <
0.2` stays legible in a way an integer does not.

**An edge joins objects, not sightings.** A pairing is therefore not rewritten on every revision: it
persists, and its standing ages across runs, which is what the confirm-and-grace counting always wanted.
Asking what moved between two builds is a query over two observations of one object, which is also the
differential test the thesis is built on, and the drift watchdog re-scores persisted edges against stored
observations without re-pairing anything.

One table for all five models rather than five tables: they share almost no columns, five tables would
mean five near-identical write paths and a union in every read, and the facts a predicate names are
common to all of them. What is particular to a model stays in json, where nothing queries into it.

**A revision identifies one stored state of a target, and nothing else.** It is minted per write, in
order, so that two runs over the same page are two revisions and the earlier one keeps its rows. An
earlier draft of this document said a revision is the transform hash the identity machines carry; that was
wrong on the facts. The only such hash is per file, is never persisted, and covers the text of JSX
openings alone, so a changed hook or stylesheet leaves it identical.

It is worth saying why a content hash is the wrong choice here, because it is the tempting one. A write
replaces the rows at its revision: it deletes that revision's edges and ballots and upserts its
observations. Under a hash of what was measured, a change that moves boxes but not identities — a padding,
a gap, a font size, a fill, which is every change the differential thesis test makes — lands on the same
revision and overwrites the baseline it was meant to be compared against. The baseline would be destroyed
silently rather than the write refused, and the one test this plugin exists to pass could not be written.
A content hash is a cache key; a store needs a history key.

The questions a content hash would have answered are answered by columns on the run instead: the page's
shape hash and the design's content hash sit beside each other on the row, so "did the page's structure
change" and "did the design change" are both a predicate away. Whether two runs saw the same _source_ is
not answered yet, and is deliberately left unanswered: aggregating per-file digests over whatever the dev
server happened to transform would be a confidently wrong answer, and nothing has asked the question.

### A standing belongs to an edge, not to a node

`Cardinality` declares `one-to-many` and `painted-by`, and nothing emits either. The unique index on
`edges` already permits several rights for one left, so the table is not what forbids it: a `Mapping`
holds one standing per node, and a second partner for the same node has no standing to hold, which
`rowsOfMapping` refuses. The standing moves onto the edge.

This is not schema tidiness. One Figma frame is routinely a wrapper element and an inner element, and
the change the agent has to make belongs to exactly one of the two. A tool that can only name one node
per design fact points at the wrong element half the time, and that is the difference between an exact
instruction and a hint. The research's answer to many-to-many is a minimum-weight edge cover over the
pruned candidate graph, with one identity per level of the hierarchy so a consumer asks at its own
granularity; both want an edge that can carry its own standing.

## Approaches considered, for the page's identity and the tree in the store

- **A stable key, and nothing stored.** Read the key from the stamp, persist all seven edge kinds, put
  the position back in `KeyedOpening` and a place in the tool output. Fixes the wrong-element bug and
  gives the agent a file position. Leaves a run unexplainable once the page has moved, nothing queryable
  by node property, and the sweep harness keeping its own private records.
- **A stable key, and the five models stored.** The above, plus `nodes` and `runs`, edges as real
  foreign keys, standings per edge. A run is explainable afterwards, many-to-many becomes expressible,
  and the sweep is a query over product data rather than a second pipeline. Costs a write path that
  keeps the trees and the rows in step, and one migration. Roughly three hundred rows per revision on
  the example page, which is nothing for SQLite; the cost is code, not storage.
- **The selector bundle and a re-anchor cascade.** Each stored node carries a redundant bundle and each
  run re-anchors the live page against the stored nodes through an ordered cascade, minting an explicit
  orphan where nothing matches. The right answer for two unknown trees, and the wrong one here: we author
  the identity and the transform reports every edit to it. Deferred until something unlogged needs it.

**Chosen: the second.** The first leaves the thesis unanswerable, and the third pays for a search we do
not have to run. The first is a prerequisite of the second rather than an alternative to it: a tree
stored under a positional key is the present bug with more rows in it.

## The correspondence is a model that is kept and repaired, not a result recomputed

`wide-sweep.md` names the framing this plugin had been reaching for without a word for it. Triple graph
grammars keep a first-class, persisted _correspondence model_ between two artefacts and define rules
that repair it when either side changes, rather than recomputing a matching from scratch on every look.
That is what the store is for, and it is why a node that the store reasons about has to be in it.

Everything below follows from taking that seriously, and each piece is a requirement some algorithm in
`docs/research/shortlist.md` cannot be implemented without. The point is not to implement them all now.
It is that the tables must not be the reason one of them cannot be added later.

### An edge carries a relation, a level and a fan-out

- **A relation type, per iSTS.** `linguistics-alignment.md` calls SemEval-2016 Task 2 the best available
  template for a gold standard: a many-to-many alignment where each link carries a relation
  (equivalent, more-specific, related) and a score, with the scorer defined over that. An edge here gets
  the same: `equivalent` when a design node and an element are the same thing, `contains` when the
  element is a wrapper around the thing, `part-of` when it is one of several elements realising it,
  `related` when they correspond without either claim. Cardinality says how many; the relation says what
  the correspondence _is_, and that is what tells an agent which of a wrapper and its child to edit.
- **A level, per hierarchical orthologous groups.** `biology.md`: nested groups give _"one identity per
  ancestral level, so the right granularity exists for every query"_, and the transfer written beside it
  is to maintain nested correspondences — section to `<section>`, card group to list, leaf text to text
  node — and let a consumer query at its own level. `design-to-ui.md` makes it compulsory rather than
  nice: GVT and GUIPilot both concluded independently that designer grouping and developer nesting
  disagree systematically, so matching happens at leaf level with spatial constraints and containers are
  scored from their matched descendants. Both kinds of pair are real, and both are stored; an edge names
  the container edge it sits under, so a region query at one level does not have to re-derive the other.
  This is also the cartographic MRDB reading in `wide-sweep.md`: persistent links between the same
  terrain at different levels of detail, with updates propagated along them.
- **A fan-out.** `identity-stability.md`, on origin analysis: identity across versions includes splitting
  and merging, 1:N and N:1, so _"identity is not a function — needs fan-out"_. A standing therefore
  belongs to an edge rather than to a node, which is also what Padó and Lapata's minimum-weight edge
  cover produces: every node covered, a node free to take several partners.

### Sure and possible are already the standings

Och and Ney score a predicted alignment against human annotation over two link sets, sure and possible,
and `stability-evaluation.md` keeps that distinction as the convention. `matched` and `tentative` are
those two sets, so the evaluation the thesis needs is a query over standings and nothing new has to be
recorded for it.

### A canonical unit and its members are rows

`biology.md`'s instruction is to fix a canonical normalization of each side first and only then pair,
and `shortlist.md` §1.8 makes canonicalization the first move: an `svg` and its paths become one node,
adjacent inline spans from one text layer become one run, a Figma group that paints nothing becomes
transparent — _with the unit-to-member expansion recorded_. Recording it needs a correspondence inside
one model, which `fom-fom` already provides for the design side and nothing provides for the page side.
A node names the canonical unit it belongs to, in its own model, and the unit is a node in the same
table; the page side gains the one kind it lacks. Pairing runs over units; a delta is reported
against the member the agent has to edit.

### An explained wrapper stays explained

One wrapper element inserted around five children is one event, not five mismatches: Gotoh's affine gaps
charge an open cost once and an extend cost per level. PRANK's lesson in `biology.md` is the one that
touches storage — an insertion once explained must never be re-penalized, or every re-run drifts. So the
wrapper explanation is a stored reason on the edge that carries it, and a later run reads it rather than
charging for it again.

### A `src` node says where its component comes from

The plugin that this one replaced kept a `components` table with the file, the line range, the props, the
package and the import specifier, and a `component_sites` table with a line per use. A `SrcNode` here
carries the component's name and its props and not the specifier, so the plugin can say _use a card_ and
not `from '@/components/ui/card'`. The specifier, the package and the version belong on the `src` node;
they are what makes the answer something an agent can act on without a search.

### Why all seven kinds are persisted, not one

`wide-sweep.md`, on jointly aligning several versions of a piece of music: when three descriptions of the
same thing are matched, joint consistency across the three beats two independent pairwise matches. This
plugin has five descriptions. `fom-dom` alone cannot be checked against anything; `fom-dom` together
with `fom-src`, `com-dom` and `com-src` closes a square whose two paths must agree, and a disagreement is
a finding about the matcher rather than about the page. That is a query, once all four are rows.

### What this does not add

No selector bundle, no re-anchor cascade, no edit script. The identity question is answered by the
transform that stamps the code, the correspondence is kept rather than rebuilt, and an edit script — the
thing every AST differ produces — is meaningless here, because nothing is ever applied to transform one
tree into the other.

## What the review changed, and what the tables refuse to carry

Two readings were taken of the sections above before any of it was built: one against this package's own
code, one against the fourteen research notes the earlier sections had not drawn on. Both found real
things, and both found this document claiming work that the code had already done.

### Corrected against the code

- **A rendered element already names its own source position.** The `fom-dom` → `com-dom` → `com-src`
  chain this document described as the route to a file and a line is not the route a caller needs. The
  stamp carries `file:line:column` and the measurement reads it, so what is missing is a field on the
  tool output, not four persisted edge kinds. The chain still matters for the _stored_ answer, where the
  position a past run saw has to come from a row.
- **An instance is told from its repeats by counting document order.** A repeated opening becomes `K`,
  `K#1`, `K#2` in walk order, which is the positional key this document set out to remove, at a smaller
  scope. On the one page the thesis test uses, two mapped plans and six mapped features per plan make
  this the common case rather than an edge case, so it lands with the key change or the key change is
  not true. The framework already demands a stable list key for exactly this reason, and the transform
  can emit it, so the instance takes it; order-counting stays only where no list key exists.
- **The fast path serves stale keys before any check runs.** A target whose paired fingerprints all
  still occur is returned from the store without re-pairing, so an inserted element leaves every old
  positional key in place and `design_get` answers from them. The identity change has to reach the fast
  path's guard, not only the readers.
- **`fom-fom` already exists**, so same-model correspondence is not a new concept; the page side gains
  the kind it is missing.

### Cut, after review

- **The level column.** A container pair is a property of the nodes, and once a node row carries its
  parent, "which pair does this one sit under" is a join. Storing it would also order the write path —
  the container's edge before its children's — for a fact that costs nothing to recompute.
- **A relation and a cardinality as two columns.** They cannot disagree without one being wrong:
  `part-of` is `many-to-one`. One enum carries the relation, and the count is a `group by` over the rows,
  which cannot drift from them.
- **Persisting the stamped edges.** `com-dom` and `com-src` are derived from the stamps alone, on every
  measurement, with no design, no scoring and no solver. What cost something to compute is stored; what
  the page states for free is read.

### The two dimensions that go in now, and the ones that stay reachable

The test for a dimension is whether adding it later changes what an already-stored row _means_.

- **An observation.** A measurement is taken at a width, and a layout read at one width cannot tell a
  constraint from a coincidence — the layout-inference work is explicit that more than one size is
  needed, and this package already has a reflow vocabulary with a single width behind it. A node row
  that later means "this node as observed under these conditions" makes every row written before it
  ambiguous, so the observation is part of the key from the start. It is one named value, not a number,
  so a width today and a width-with-theme-and-state tomorrow cost the same.
- **A run.** A revision is a build of the source, and several runs share one. Anything a run resolves
  rather than inherits — the strategy in each slot, the tolerance values, a dustbin price, a calibration
  quantile, solver state — has nothing to attach to unless a run is a row with an identity. It is also
  what the thesis asks for.

Everything else the second reading asked for is additive and stays unbuilt: a fractional mass beside a
candidate's score, belief-propagation messages, dual potentials, a ladder of lossier subtree hashes, a
conformal prediction set per candidate. Each is a column or a table keyed by the run, added when the
algorithm that writes it arrives. A column no code writes is not preparation; it is a claim that a
feature exists. The one case between the two is a second-best solution — a rank would have to enter the
edges' unique index, which is a table rebuild, though the rows keep their meaning. That is accepted.

### A tolerance that cites the wrong paper

`spatialFilter: 's-cielab'` is declared in the tolerances and read by nothing, and it cannot be honoured
as written: S-CIELAB filters an image through opponent-channel contrast sensitivities before the metric
is applied, and what this plugin compares is two declared colour values, which have no pixels to filter.
The raised threshold for text and edges stands in for that missing filter, and the figure it was taken
from predates CIEDE2000 by seven years, so it is a ΔE\*ab number wearing a ΔE00 label.

What is defensible: one ΔE00 unit is the metric's own threshold, which is what the flat-area tolerance
says, and no citation is needed for it. The text-and-edge tolerance is this project's calibration, to be
set by the bench against the corpus and labelled as provisional until it is. The declared filter is
removed rather than left as a field no code can honour. The reason it has not been calibrated already is
the open defect behind it: the example page is written entirely in `oklch()`, which the colour reader
returns as unstated, so fill scoring is blind on the one page the thesis measures.

## A pixel is a signal too, and it is attributed to a node or it is not reported

Everything above compares _stated_ facts: a design node says 32 and an element's computed style says 24.
That is the cheap, exact signal and it is the right one to lead with. It is also incomplete. A page can
agree with its design on every property this plugin reads and still look wrong — a shadow the vocabulary
has no kind for, a glyph that renders differently, an image that loads at the wrong crop, an overlap no
box comparison catches because both boxes are where they should be. The page and the design are both
things you can _look at_, and declining to look is leaving the most direct evidence unread.

So the rendered image is a third reading, beside the design's facts and the page's facts.

### What it compares

A region of the page as the browser rendered it, against the same region of the design as Figma renders
it. Both are already available: the page is captured through the capture the agent already uses, and a
Figma node exports as an image through the same doors the design facts come through. Neither needs a new
integration.

### A difference belongs to a node, or it is unattributed

This is the part that makes it useful rather than a screenshot-comparison toy. A pixel difference on its
own is a coloured blob with coordinates; what an agent can act on is _which node_ differs. Both sides
already carry a box for every node, so a region of difference resolves to the smallest node whose box
contains it — on the page side through the `dom` tree, on the design side through the `fom` tree — and the
pairing already says which of those two are the same thing.

- A difference inside a paired node's box is reported against that node, so it joins the hints the caller
  already gets for that element, with a file and a line beside it.
- A difference that falls inside **no** paired node is reported as **unattributed**, with its box, and is
  never pushed onto the nearest node. An unattributed region is a real and useful finding: it means
  something is rendering that the pairing does not know about, which is exactly the case a stated-fact
  comparison cannot see at all.
- A difference spanning several paired nodes is reported against each, not against their ancestor. The
  ancestor is where a reader looks when the children all differ, and the levels already express that.

### Why the threshold is not a pixel count

Two renderings of the same thing differ in thousands of pixels for reasons nobody cares about:
anti-aliasing, subpixel positioning, font hinting, a one-unit rounding in a gradient. A count, or a
percentage, says nothing about whether a person would see it.

The tolerance this document already states is the right one here too, applied to the image rather than to a
pair of colour values: a difference is reported when it would not be expected by chance, which is the
a-contrario rule the tolerances already carry for every other channel. In practice that means the
comparison runs on a perceptually filtered image — which is where the spatial filter this document once
declared for colour values genuinely belongs. It was removed from the colour tolerance because a declared
colour has no pixels to filter; the image comparison is the place it is meant for, and it returns here
rather than being reinvented.

The same discipline as everywhere else: a region whose difference is below the threshold states nothing,
and a region that could not be captured or exported is unread and said so, never silently treated as
agreement.

### What this is not

It is not the primary signal and must not become one. A pixel difference says _that_ something differs,
never _what to change_ — it cannot say `gap-8`, and an agent handed a diff image learns less than one
handed a property and a line number. The stated-fact comparison keeps leading; the image is what catches
what the vocabulary cannot name yet, and what tells a caller the vocabulary has a hole.

It is also not a replacement for the eleven hint kinds that have no emitter. A shadow that differs should
eventually be an `effect` hint with a token; until it is, the image is how anyone learns the shadow is
wrong at all.

### This was built once, and most of it should be taken rather than rewritten

The plugin that this one replaces had a working image pipeline, and the newest design branch before this
one (`origin/feat/design-sources`) still carries it. Read it before writing anything:

- `packages/plugins/design/src/raster/raster.ts` — a `Raster` over raw `{width, height, data}` pixels with
  `crop`, a `background` that takes the median RGB of a region while excluding its edges, and PNG read and
  write through `pngjs`. The edge exclusion is the part worth noticing: it is how you read what colour a
  region _is_ without the anti-aliased boundary dragging the answer.
- `packages/plugins/design/src/check/image-machine.ts` — the comparison, as a machine with three levels,
  each with its own diff phase: **files** (an image asset the design states against the one the page
  loaded), **shots** (a node rendered on its own), and **screen** (the whole region). Candidates carry the
  node, its box, the asset and the shot; the result is a per-node mismatch ratio plus a mask.
- `pixelmatch` and `pngjs`, both already in the catalog.
- `check_log.image_mismatch`, a `Record<string, number>` of per-node ratios.

Three levels rather than one is the insight to keep. A whole-screen diff tells you almost nothing — a
single shifted header makes every pixel below it differ — while a per-node shot comparison answers the
question an agent asks, and an asset comparison catches the case where the page loaded a different file
entirely, which no amount of geometry or style reading can see.

What that pipeline did **not** do is keep the images. Only the ratios were persisted, so a past run could
say a node differed by 7% and nobody could ever look at it again. That is the same fault as a run that
cannot be explained after the page changed, which the node tables exist to fix.

### An image is a file, and the store holds a reference to it

The bytes do not go in the database. A screenshot is hundreds of kilobytes and a run produces one per
compared node; a store that holds them stops being queryable and starts being a blob archive.

- The images are written under the plugin's own storage directory, beside the database that references
  them, and are **content-addressed**: the name is the digest of the bytes. Two runs that rendered the
  same node write one file, which matters because most nodes do not change between runs.
- A row holds the reference: the digest, the byte length, and the dimensions — enough to find the file, to
  know it is the file it claims to be, and to show it without opening it.
- Three images are referenced per compared node: what the page rendered, what the design renders, and the
  mask of where they differ. The mask is what makes a finding reviewable rather than a number.
- A reference whose file is missing is **unread**, stated as such, never treated as agreement — the same
  rule every other reading in this document follows. Images are the one kind of fact a cleanup can delete
  out from under a row, so this case is real rather than theoretical.
- Deleting images is a separate concern from deleting rows, and nothing in this document requires them to
  be kept forever. A run whose images are gone is still a readable run; it is only no longer a reviewable
  one.

### What "and nothing else" means, exactly

The claim this plugin makes is that it reports where a page departs from its design **and nothing else**.
The second half needs a boundary, because a change to one node moves others by construction: inset a
node's padding and its children's boxes move with it. A finding on one of those children is a consequence
of the change, not a false report, and a claim that forbids it would be false in a way that makes the
plugin look broken when it is right.

So the boundary is the subtree. A deviation touches a node and its descendants on the page side, and the
claim is that **nothing moved outside that subtree**. Inside it, a moved finding is legitimate and is
reported rather than suppressed.

Two conditions keep that from becoming an excuse, and both are part of the claim rather than of any one
test:

- **What the boundary forgave is named.** A result says which findings fell inside the touched subtree and
  which fell outside, by node and by kind. A weaker claim that cannot be audited is not a weaker claim, it
  is an unmeasured one.
- **Inside is reported, not dropped.** A padding change that moves a `fill` finding on a child may be
  correct, or it may be a reader taking a parent's box through its children — which is a defect of that
  reader. Suppressing the finding hides the difference between those two cases, which is the only thing
  worth knowing.

## Nothing in the vocabulary says the words are different

Seventeen hint kinds describe how a page is laid out, typed, painted, bounded and escaped. None of them
carries what it _says_. A design node states the text `"JULIA HUANG"`, the page renders `"Nothing like what
it said"`, every box agrees, every token agrees — and the plugin reports nothing, because there is no kind
in which that sentence can be written.

The differential proved this rather than a reading of the code suggesting it: a retext deviation, aimed at
a node whose design states the text, mints a run, re-pairs, and produces no finding.

### Why text is not just another property

It is tempting to make it a field on an existing kind, and that is wrong twice over.

Text is **what the page is for**. A wrong colour is a defect in how something looks; wrong words are a
defect in what it says, and the two do not belong to one verdict. A caller reading "this heading departs
from the design" wants to know which of those it is without opening anything.

And text is **not a value with a tolerance**. Every other channel compares a quantity against a measured
threshold: a length against pixels, a colour against ΔE00, a spacing against the grouping it competes in.
Two strings are either the same or they are not, and the interesting cases in between are not numeric —
a placeholder left in, a truncation with an ellipsis, a translation, a casing transform the design applied
and the page did not, whitespace that differs invisibly.

### What the kind says

A `text` hint states what the design says, against what the page renders, for a node that paired. It
carries the design's string and the page's string, and it names which kind of difference it is rather than
scoring a distance:

- **the same**, after the normalisation the design itself states — a design whose text case is `UPPER` and
  a page rendering lower case through a CSS transform agree, and a `text` hint is not emitted;
- **different words**, the plain case, where the two strings are not the same thing;
- **truncated**, where the page's text is the design's cut short, with or without an ellipsis — common
  enough, and actionable in a different way, that collapsing it into "different" loses the point;
- **a placeholder**, where the page renders what a developer left behind — "Lorem ipsum", "TODO", an empty
  string where the design states words.

Where either side has no text to read, the hint is **unread** and says so, never a difference. A node whose
design states no text is not a node whose text is wrong.

### What it does not do

It does not compare text the design does not state. It does not reach into an image to read words. And it
does not carry an authored form the way a length or a colour does: there is no token for a sentence, and
the escape ladder has nothing to say about it. A `text` hint names a file and a line — which the stamp
already gives — and the words to put there.

The dice coefficient the pairing already uses over words is a _matching_ signal, for deciding which design
node an element is. It is not this: two nodes can pair on 90% word overlap and still differ in exactly the
10% that matters.

### A hint says what is wanted; the delta says what was found

The hint payloads for spacing are functions of the **wanted** value alone. A `pad` hint carries the
design's padding and an `escape` carries the value the ladder refused, with a fixed reason — neither
carries anything derived from what the page actually shows. The magnitude of a departure lives solely in
`Delta.observed`.

That is the right division, and it has a consequence worth stating because it cost a night to find: a
differential over hints alone can see a channel switch **on or off, never by how much**. Two runs whose
pages differ by 8 pixels emit byte-identical hints; only the delta distinguishes them. So anything that
drops the observation — a reader that accepts a property family and then looks up one bare key, a scorer
that answers `absent` where it meant `unread` — turns a precise finding into a silent one while leaving
every hint in place and every test on hints green.

Two rules follow. A scorer that accepts a family of property names reads the same family, never one
member of it. And an observation that could not be read says so as unread, so that the difference between
"the page agrees" and "we could not see the page" stays visible in the only field that carries it.

## An amount is honoured by its length, and grouping is a different claim

A `pad` hint and a `gap` hint each state an amount: a token the project names, a count of its spacing unit, or
`none` where the design states the absence of a length. A `relation` amount (`equal`, `tight` and the rest) states
no length at all; it states how the spacing reads against its neighbours.

Those are two different claims and only one of them is about pixels. The delta machine scored both through
`grouping`, which asks whether the inset dominates the gap — `around === 0 ? inside === 0 : inside * RATIO <= around`
— and answers `agrees` whenever both sides fall on the same side of that test. A design stating no padding and a page
rendering 32px of it both group, so the check reported `honoured: 32px` against a hint whose own text says `none`.
The page was deviated, the hint was right, and the verdict told the agent the page was fine.

So: an amount is honoured by its length. Where a `pad` side or a `gap` carries a token, a unit count or `none`, the
observed computed length is compared against the length the amount names, within the measured tolerance, and a
difference beyond it is `violated` however the two sides group. Where the amount carries a relation, grouping is the
whole of the claim and stays exactly as it is. `none` names zero; it is a claim about the design, so a page that
renders a length against it differs.

Grouping does not go away and is not demoted. It still decides a relation amount, and it still makes an inset
`unstated` where either side paints a region, because a painted edge is not a content edge. It simply stops standing
in for a measurement nobody made.

## A reading is chosen by what the node holds, and whitespace is not a letter

The words a page renders for an element come from three different places, and which one is right depends on what the
element holds rather than on a preference between them.

An element with its own text and text-bearing children holds mixed content, and where the child's words sit among the
parent's is knowledge only the page has: that reading comes from the page itself, `element.textContent` in the
browser and the recorded whole text in a corpus. An element whose children contribute no text has nothing to
interleave and its own text nodes are the whole content, joined the way a leaf's are. An element with text-bearing
children and no own text of its own contributes nothing to interleave either, so its reading is its children's
readings in child order, each read by the same rule.

Two things are unrecoverable from what the harvest records, and both are stated rather than guessed at. A line break
sitting between a parent's own text and a child's words is lost, because the recorded whole text carries no
whitespace for it and the own-text join cannot place the child. And a reading the recording truncated is partial: a
container whose whole text carries fewer non-whitespace characters than the own texts beneath it reads as unread, and
reports nothing, because a partial reading must not produce a difference.

That letter count answers one question only: whether the recording kept every letter beneath the node. A truncated
reading carries fewer of them and is refused. A reading that kept every letter and lost a space carries exactly as
many and passes, because the count never looks at whitespace — the two failures do not share a signature, and the
guard is not confusing them. It is simply not the thing that catches a welded word.

The guard is not widened to chase one, because a rule that counted whitespace would start refusing legitimate
readings whose whitespace the page collapsed differently from the recording. A break between words is handled where
it belongs, by choosing the reading, and what remains lost is only a break between a container's own words and a
text-bearing child's, which is the one case that reads the recorded whole text.

## A width is not a sample, and a hint holds the widths it is true for

A page's layout does not vary continuously with the viewport. It is constant over a run of widths and changes at a
boundary: a media query takes effect, a flex row wraps, a grid drops a column, a line of text breaks one word later.
Between two boundaries nothing about the structure changes and only the geometry stretches, and a check measured at
one width inside that run says exactly what a check at any other width inside it would say.

So a width is not a sample to be taken. Measuring at one width is arbitrary, measuring at three is arbitrary more
expensively, and measuring at ten thousand measures the same answer ten thousand times. What a run establishes is the
**intervals**, and what a hint carries is the interval over which it holds. A viewport is then answered by finding
the interval that contains it, with no measurement at all. That is what makes the graph re-usable across viewports
rather than re-computed per viewport.

An observation is keyed by an interval rather than a width: not `w1440` but the half-open run of widths whose
structural print is the same, with the width actually measured recorded inside it. Two observations of the same
object over two intervals are two sightings of one thing, exactly as two revisions are.

### Where a boundary comes from, cheapest first

1. **The stylesheet states it.** Every declaration the vocabulary harvests already carries its condition, and
   `@media` and `@container` conditions name their widths. Those are read, not searched for: a declared breakpoint is
   a boundary known before anything is measured, and a page is measured once inside each run the declarations imply,
   plus one pixel either side of each boundary to prove the transition is where the stylesheet says it is.
2. **The layout transitions without declaring it.** A flex row that wraps, a grid with `auto-fit`, a line of text
   that breaks differently — none of these declare a width and all of them move structure. A boundary like this is
   found by bisecting between two declared boundaries on the structural print: the print either side of the midpoint
   is the same or it is not, and the boundary is pinned to the pixel in a logarithmic number of measures. This runs
   only between declared boundaries whose prints differ, so a page whose structure never changes without a media
   query costs nothing for it.
3. **The design states it.** Frames at several sizes straddle the boundaries their file was drawn for, and a stated
   reflow (`stack`, `wrap`, `scroll` past a `minChildWidth`) names one directly. These are the design's claim about
   where a boundary belongs, which is a different thing from where the page puts one, and a check that finds them in
   different places has found a real departure rather than a measurement problem.

The cost of establishing every interval on a page is therefore on the order of twice the declared breakpoints plus a
logarithm per undeclared transition — tens of measurements for a page of any width range, not thousands.

### What the design's side of a narrow viewport is

A design ref names a set of frames rather than a single node. A frame covers the widths it was drawn for, and a page
interval is checked against the frame whose range contains it. Where a file holds only one frame, the stated reflow
on a node is used instead and every sizing or fill conclusion drawn from it is marked a prior-driven guess, because
one frame cannot distinguish a real constraint from a coincidence (Mockdown); two frames separate fixed from fill,
three to four separate linear growth from a clamp, and k breakpoints need k+1 frames to straddle them. Every finding
says which of the three it rested on, and a width no frame covers and no reflow statement reaches is unserved with
its reason, never answered with a confident pixel.

### The page is re-laid-out beside itself, not resized under the user

Establishing an interval means reading the page at a width, and a boundary search means reading it at several. Moving
the real viewport to do that is the wrong instrument: it is visible to whoever is watching, it serialises every read
behind a settle, and it has to be put back afterwards or the session is left somewhere the user did not leave it.

This was solved once already and the solution is taken rather than rebuilt. The previous plugin loaded the route into
an offscreen iframe and resized that — `packages/extensions/design/src/client/mirror.ts` on `origin/design-catalog` —
keeping one frame alive per route, so a new width costs one resize and one read instead of a reload. A width implies
a height from a small table of screens rather than an invented number, because a page measured at a phone's width and
a desktop's height is a page nobody has.

A mirror is not the live page, and the ways it can differ are recorded rather than assumed away: fonts the host
loaded and the frame did not, canvases whose content the frame will not reproduce, inline width and height styles the
host set after load. Those are read alongside the measurement and ride with the observation, so an interval
established in a mirror says it was, and a finding resting on one can be weighed against a live reading of the same
width.

The live viewport stays available for the width the user is actually at, which needs no mirror and no restoring.

## One store, per checkout, and a design is nobody's

The store is one database for the machine, under the plugin's storage directory, and today every row in it is
attributed to a project by the absolute directory the engine was started in. That is wrong in both directions at
once: a Figma file is cached once per directory although it is the same file for everyone, and a run's conclusions
die with the directory that produced them although they are the thing anyone would want later.

A row belongs to a **checkout**: one working copy of one repository, at a path, on a branch. Git named it, and the
word says what it is. It is deliberately not called a tenant. Tenancy means parties who must not read each other,
and the whole point here is that they read each other — a fresh checkout seeds from its parent, and one lane asks
what another branch concluded. Nothing is kept out of anything; what the separation buys is independent writes and
honest attribution, not isolation.

```
checkouts(id, path, repo, parent, created, last_seen, state)
runs(..., checkout, branch, head, dirty, ...)
```

`targets` carries a `checkout` and is unique on `(checkout, route, designFile, designNode)`, which is what enforces
the separation; `runs` carries one too, because a run must stay attributable after its target is reclaimed. Nothing
else carries it. `objects`, `observations`, `edges` and `ballots` all hang off a target and inherit the checkout
through it, and a column they could derive is a column that can disagree with what it was derived from — a row whose
checkout contradicts its target's would silently split or merge a page's history and nothing would catch it.
Retention sweeps join through the target, which costs nothing in a batch.

A composite index is only usable from its leftmost column, so `checkout` leads every index it appears in.

The branch, the head commit and whether the tree was dirty are properties of a run, not of a checkout: a checkout's
branch changes whenever someone switches, so a branch stored beside the path would describe today rather than the run
it is quoted for. `checkouts` holds only what is stable about the place — where it is, which repository, what it
branched from, whether it still exists.

`designs` and `images` carry no checkout at all: a design is nobody's, keyed by file, node and version, and an image
by the hash of its bytes.

The id is minted once and kept in the checkout itself, never derived from the path. A path-derived id turns a moved
or renamed folder into a new checkout, which is the cold start arriving by another door. The path, branch, head and
whether the tree was dirty are recorded as attributes, for attribution and for finding things again: a run against
uncommitted changes must not be quotable as what a branch concludes.

Why per checkout rather than per repository: N settles run in parallel, one per checkout, and a shared target row
would have each of them reading back fingerprints another branch had just written — the carry-over that exists to
keep pairing stable would be importing an unrelated page's history. The write contention this avoids is small
either way; the poisoned carry-over is not.

`parent` is the checkout this one branched from, so inheritance is a pointer rather than a copy: a first settle may
read its parent's rows, read-only, in the same database, and diverge from there.

### What is reclaimed, and saying so

The database only grows, and the tables grow at very different rates, so retention is stated per table rather than
as one age.

`ballots` are the diagnosis of a pairing — every candidate the solve considered, its score and whether it won — and
they dominate the volume: hundreds kept of thousands considered, per run, per page. They are kept for the last few
revisions of a target. `observations` are the carry-over the next settle reads, so the latest revisions of a target
are input and the older ones are history; the history goes first. `runs` are the record anyone quotes and the rows
are small, so they are kept long. `objects` are the identity spine and are never reclaimed while any kept row names
them, because deleting one re-mints an identity and silently breaks the carry-over that depends on it. `designs` are
a cache and go by least recently seen. `images` are swept by reachability, which the asset section below states in
full, correcting the reference counting this paragraph first named.

A checkout whose path is gone becomes dormant rather than deleted. Its working rows are reclaimable after a grace
period; its runs are kept, because results outliving the place that produced them is the point.

Two rules make this safe. A reclaim never changes an answer about a run that was kept, which is why a run's counts
live on the run row rather than being recomputed from the detail beneath it. And reclaimed is a recorded state, not
an absence: a query for the ballots of a reclaimed revision answers that they were reclaimed and when, never zero
rows. A reclaimed record and an empty one must not read the same, or retention manufactures the same false history
a stale record does.

Reclaiming runs when the engine starts and as a bounded step after a write, never on a timer nobody asked for, and
on demand from the CLI, which can also report what a reclaim would take before it takes it.

## An asset is found through the run that made it, and swept when no run still names it

A check now takes pictures: a screenshot of the page region and an export of the design node, kept as bytes
addressed by the sha256 of those bytes. Addressing them by content was right and is already built. Naming them
was not: an `images` row carries `digest`, `bytes`, `width`, `height` and `at`, and nothing anywhere records
which run, target or region a picture came from. The digest reaches a caller once, in the answer of the call
that made it, and never again.

That single omission causes both of the problems this section exists to fix. A picture that nothing names
cannot be found, so nobody can look at what a check compared. And a picture that nothing names cannot be
proved dead, so nothing can ever be deleted and the directory grows without bound. The storage half of this
was finished weeks ago; the naming half is what both reading and reclaiming wait on.

### What the prior art settles, and what it does not

Nothing off the shelf does this. `cacache`, npm's own content-addressed cache, collects against its index but
surfaces no grace period. The content-addressed packages in the registry store and do not collect. Four
projects that hand-rolled it — a blob store with attachment records, an atomic server, a personal storage
system, a small container registry — independently arrived at the same three pieces, and those three are what
this section adopts: the references live in SQL, the sweep is a mark from roots rather than a count, and a
blob is deleted only when it is both unreachable and older than a grace period.

The grace period is the piece that is easy to miss and expensive to omit. A picture is written before the row
that names it, so a sweep landing between those two writes sees an orphan that is about to be referenced. An
age floor is what makes the window safe, and `images.at` already records the age.

opencode is worth naming as the case that looks like prior art and is not. It keeps file snapshots as git
trees in a shadow repository — a `.git` directory under its own data folder pointed at the user's working
tree — so it gets content addressing, deduplication and compaction free from git while touching nothing in the
user's repository. It is a good answer to storing. It is no answer to reclaiming: those snapshot trees have no
refs, so git's own prune would treat every one of them as garbage, and the project therefore packs loose
objects into pack files and deletes nothing, ever. Its store only grows. This plugin does not use git for
assets: git earns its keep on many versions of text that someone wants to diff and restore, and buys nothing
for a handful of PNGs beyond a prune that would have to be prevented.

Reference counting, which an earlier reading of this section named, is the wrong mechanism and is corrected
here. A count is a second source of truth that a crash between the write and the increment corrupts, and it
cannot express the rule that actually holds — that a picture is alive because a run that is still kept names
it. Reachability from the kept rows states that directly and cannot drift from it.

### The referrer, and why it is not shot-specific

An asset is reached through a referrer row that says what the asset is of. The shot cache is the first of
these and arrived by accident: `(file, node, render, scale)` naming a digest is exactly a referrer, written to
answer a different question. It generalises rather than being copied — a referrer names its asset, the run and
region it belongs to, and the role it played, where a role is the page side, the design side or the difference
between them.

The difference is kept for now, and this is the one claim here that is a guess rather than a decision. A
difference recomputes from two bitmaps that are themselves kept, and comparing two images is fast, so storing
it may be paying disk for something cheaper to derive. Keeping it is the shape that lets the question be
settled by measurement: if recomputing a difference costs less than holding it, the referrer for the
difference role goes and nothing else changes.

### The knobs, and who turns them

Retention is this plugin's own policy and not a user's choice, so none of it reaches settings. It lives beside
the tolerances, in code, as named values that are read in one place and are trivial to change while an
algorithm is being tuned: how many revisions of a target keep their ballots, how long a run is kept, how old
an unreachable asset must be before it is swept, and the ceiling in bytes the asset directory may reach.

The ceiling is the one that must hold without anyone watching, because a check that runs on every call writes
two pictures on every call. When the directory is over its ceiling, the sweep takes the oldest unreachable
assets first and keeps taking until it is under, and it says how much it took.

### Finding one, before there is anywhere to look

A run's pictures are answered by the query tool, which already answers rows from the store, and `from` gains
`assets`: one row per referrer, with its digest, role, run, region, width, height and byte count, filtered by
the same predicate language as everything else. That is deliberately the whole of it for now. A panel that
shows the page beside the design beside the difference is the right home for this eventually and is worth
building only once the thesis has settled, because until then the thing being iterated on is the algorithm and
not the view.

### What a reclaim must never do

Both rules that govern the rest of retention govern assets unchanged. A reclaim never changes an answer about
a run that was kept, which is why a run's counts live on the run row rather than being recomputed from the
detail beneath it. And reclaimed is a recorded state rather than an absence: a query for the assets of a
reclaimed revision answers that they were reclaimed and when, never zero rows, because a reclaimed record and
an empty one reading the same is how retention manufactures a false history.

## The design answers at every width, and a frame is evidence rather than the mechanism

A design states sizing intent, and intent is a function of width: an auto-layout frame with its gap, its padding and
its per-child fixed, hug and fill is a layout that can be evaluated at any width at all. So a design with one frame
is already responsive, and the design answers at every width by evaluating that intent — never by choosing a picture
drawn near it.

This corrects an earlier reading of the same problem, which said a design ref names a set of frames and a page
interval is checked against the frame whose range contains it. That makes the number of frames decide whether the
design can answer, which is backwards: a single frame would then answer at one width and be silent everywhere else,
although its own auto-layout says exactly what it does elsewhere.

A frame is an observation of the design at a width, and more of them is more evidence, not a different mechanism:

- one frame gives the continuum, and every sizing conclusion drawn from it alone is a prior rather than a
  measurement, because one layout cannot distinguish a real constraint from a coincidence
- two frames at different widths separate what is fixed from what fills
- three or four separate linear growth from a clamp
- k breakpoints need k+1 frames to straddle them, because a discontinuity is only visible from both sides

Where a drawn frame and the evaluated design disagree at that frame's own width, the disagreement is the finding.
If the design states a reflow that explains it, the discontinuity is intended and the stated threshold is what the
page is checked against. If nothing states it, the design is telling us something its auto-layout does not say, and
that is reported rather than reconciled: an evaluation corrected silently by a second drawing would hide exactly the
intent we are trying to read.

So the mechanism never changes with the number of frames. The design is evaluated; the frames say how much of the
evaluation is measured rather than assumed, and every finding says which of the two it rested on.

## A capability is connected by construction, or it is not there

Four times on this branch a capability was built and never reached: stamped correspondence with no caller, three of
five models never written, a design evaluator behind no consumer, Figma-to-code edges nobody reads. Each lane did
exactly what it was asked. The seam between them was nobody's task, and nothing failed, because nothing that fails
is what an unused capability does.

There are two kinds, and they want different answers.

**A producer nothing invokes.** A strategy registered in a slot that no default selects is inert, and so is a
reader with no call site. The answer is composition rather than replacement: a slot holds an ordered pipeline, and
a stage is either in it or it is not. New work then runs by default, and the failure mode changes from silence to
noise — a bench that moves and has to be justified, rather than an algorithm that quietly never executed. That is
the argument for composing over swapping, and it matters more than the elegance of it.

**A producer that runs, whose output nobody reads.** Composition does not help here: the pipeline is correct and
the value is still dropped. What helps is requiring it. Where a value is the whole point of a producer, the
consumer's type asks for it rather than accepting its absence — every optional field is a place where a producer
can be ignored without anything noticing. A finding that must name the component it sits in cannot be built from a
pairing that never read the component edges.

What catches the rest is the dead-code gate the repository already runs on every commit. It is blind here for one
reason: the package barrel re-exports almost everything, so each internal looks consumed. A barrel that exports
what the plugin host and the tests actually import turns an unconsumed producer into a failed commit, which is the
only kind of reminder that does not depend on somebody remembering.
