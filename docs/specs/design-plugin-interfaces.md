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
