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
- Image-as-design (OCR, segmentation). **Figma is the only source.** `DesignSource` has exactly one
  implementation and no second one is planned; the interface is a seam because every source yields the
  same FOM tree, not because another source is coming. Nothing in this package may branch on which
  source a design came from, and no OCR, segmentation or ONNX dependency enters it.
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

type Ballot = {readonly candidate: Ref; readonly score: Score; readonly won: boolean}
```

The set of kinds is closed. A new strategy that needs a new pair of models adds a kind here first.

Exact kinds carry `confidence: 1`, `margin: 1` and a `reason.by` of `stamp` or `cascade`:
`com-dom` (the stamp is on the element), `com-src` (the stamp carries the location), `dom-cssom`
(the cascade names the winner). Computed kinds are produced by a `Pairer`: `fom-com`, `fom-dom`,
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

## Where parsing lives

`DesignSource.read` returns a `Tree<FomNode>`. It is the boundary: it fetches from Figma, or takes the
pasted document, and answers with the tree.

`tree-machine` is the pure Figma-document-to-tree function the Figma Layer calls inside itself. It is a
machine so the parse is testable from a JSON fixture with no network and no key, not because it is a
stage in the tool's pipeline — nothing downstream ever sees a Figma document.

## Services

Effect services, each replaceable by Layer. Signatures are the contract; implementations are not part
of this document.

**Where each one runs.** Engine: `DesignSource`, `Catalog`, `Vocabulary`, `Pairer`, `Scorer`,
`Collapser`, `Resolver`, `PinStore`, `Judge`. Browser (reached over the plugin rpc): `Measurer`,
and the `DomReader`/`CssomReader` it drives. Bundler hooks: `Stamper`, `Carrier`. Every machine runs
in the engine.

```ts
type DesignSource = {
  readonly read: (input: {readonly ref: DesignRef}) => Effect.Effect<Tree<FomNode>, DesignError>
}

type Stamper = {
  readonly transform: (input: {
    readonly code: string
    readonly file: string
    readonly root: string
  }) => Effect.Effect<{readonly code: string; readonly map: SourceMap} | null, DesignError>
}

type Carrier = {
  readonly carry: (input: {
    readonly before: KeyedFile | null
    readonly after: readonly Opening[]
  }) => Readonly<Record<number, string>>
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

type Pairer = (input: {
  readonly kind: EdgeKind
  readonly left: Tree<Node>
  readonly right: Tree<Node>
  readonly pins: readonly Edge[]
  readonly scorer: Scorer
  readonly deadline: Deadline
}) => Effect.Effect<Partial<readonly Edge[]>, DesignError>

type Scorer = (input: {readonly left: Node; readonly right: Node; readonly context: ScoreContext}) => Score

type Score = {readonly total: number; readonly terms: Readonly<Record<string, number>>}

type ScoreContext = {
  readonly parent: Edge | null
  readonly rules: Tolerances
  readonly dialect: Dialect
}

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

type PinStore = {
  readonly edges: (input: {
    readonly route: string
    readonly design: DesignRef
  }) => Effect.Effect<readonly Edge[], DesignError>
  readonly replace: (input: {
    readonly route: string
    readonly design: DesignRef
    readonly under: Ref | null
    readonly edges: readonly Edge[]
  }) => Effect.Effect<void, DesignError>
  readonly decide: (input: {
    readonly route: string
    readonly design: DesignRef
    readonly decision: Decision
  }) => Effect.Effect<void, DesignError>
  readonly decisions: (input: {
    readonly route: string
    readonly design: DesignRef
  }) => Effect.Effect<readonly Decision[], DesignError>
  readonly openings: (file: string) => Effect.Effect<KeyedFile | null, DesignError>
  readonly keep: (input: {readonly file: string; readonly keyed: KeyedFile}) => Effect.Effect<void, DesignError>
}

type Judge = {
  readonly verdict: (input: {readonly deltas: readonly Delta[]; readonly coverage: Coverage}) => Verdict
}

type Verdict = 'broken' | 'unsettled' | 'not-yet' | 'stalled' | 'done'
```

The pairer receives pins as input rather than looking them up, so on every call after the first its
search space is the unpinned remainder. The scorer is shared: the terms are not an algorithm's
private property, and a new `Pairer` Layer reuses them. A `Score` keeps its terms, not just a total: a
wrong pair has to be explainable by which term carried it, and `ballots` stores those terms per
candidate.

**A strategy composes out of strategies.** `origin/design-catalog` settled this and it is kept: a pairer
that dispatches is itself a pairer, picked by what the thing _is_ rather than by a config string in a
registry table.

```ts
const byKind =
  (pairers: Readonly<Record<EdgeKind, Pairer>>): Pairer =>
  (input) =>
    pairers[input.kind](input)
```

The `Record` being exhaustive is the point: a new edge kind does not compile until someone says which
strategy handles it. No registry module, no string lookup, and a composed pairer is one more `Pairer`
Layer.

**`Vocabulary` reads several token sources, not one.** Also from `design-catalog`, where
`tokens: config.catalog.tokens.map((source) => tokenSources[source])` fed a `TokenSource` of
`{name, read({cwd}) => Token[]}`, and a token is `{name, value, scheme, source}`: the custom property,
its value for that colour scheme, and the stylesheet that declares it. Its one implementation parsed
`:root` and `:host` custom properties out of the kit's stylesheets with postcss, found the kit packages
through the catalog, and understood `light-dark()`.

That static read is the half this design was missing. The live CSSOM gives the winning declaration and
the authored form; the static parse gives the token's name, its per-scheme value and the file that
declares it. `Vocabulary` takes both as sources and merges them, because neither alone is the dialect.

`DesignError` is one tagged union per failure the agent can act on (unreachable source, refused key,
unparsed file, page gone, deadline passed), following the existing `designErrors` style.

## Machines

Pure functions, one folder each, no IO, no service access.

```ts
type Machine<In extends Hashed, Out extends Hashed> = (input: In, previous: Out | null) => Out
```

| folder      | machine            | in to out                                                                            |
| ----------- | ------------------ | ------------------------------------------------------------------------------------ |
| `design/`   | `tree-machine`     | Figma document to FOM tree, run inside the `DesignSource` Layer rather than after it |
| `collapse/` | `collapse-machine` | FOM tree to tree plus `painted-by` edges                                             |
| `layout/`   | `layout-machine`   | FOM tree to axis, wrap and align per container                                       |
| `widths/`   | `widths-machine`   | FOM tree plus page queries to the widths that matter                                 |
| `identity/` | `key-machine`      | openings before and after to carried keys                                            |
| `identity/` | `site-machine`     | JSX to call sites and instances                                                      |
| `page/`     | `elements-machine` | measured DOM and CSSOM to elements per width                                         |
| `pair/`     | `anchor-machine`   | edges to anchors and the subtree each owns                                           |
| `pin/`      | `pin-machine`      | edges plus margins to pins, demotions and reasons                                    |
| `resolve/`  | `token-machine`    | design value plus dialect to a `Resolved`                                            |
| `hint/`     | `hint-machine`     | projection to the hint set for a region                                              |
| `check/`    | `delta-machine`    | hints plus observed to honoured or violated, per hint                                |
| `check/`    | `verdict-machine`  | deltas plus coverage to a verdict                                                    |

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
design_get:   DesignSource -> collapse -> layout -> widths
              -> elements (Measurer, Catalog, Vocabulary)
              -> pair -> anchor -> pin -> resolve -> hint

design_check: PinStore -> elements at each width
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

Identity is mechanical; pairing is computed once and then frozen.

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
- Pins are per project, keyed by route and design ref, so a new chat does not re-pair a matched page.
- A pin is reopened only by a changed Figma node hash or by an element that no longer exists. A
  challenger must beat a pin by a margin, not by a point, and a pair that moves records `moved`, so a
  flapping pair is a visible defect.

## Scoring and stability

Every stage emits its own score: collapse (is this node paint), layout (is this a row), pair
(best minus second), token (how near the named token), verdict (is this region done).

A pair's confidence is bounded by its parent's: a child cannot be surer than the container it was
searched inside. Confident pairs become anchors and pin the structure; the search for everything else
happens inside them. A later stage may contradict an earlier one, which demotes the pair and triggers
a local re-pair rather than patching the output.

The unit that re-pairs is the subtree under an anchor, so a region that is `done` can be frozen and
left alone, which is what lets the agent work region by region and receive the same hints.

## What the agent is told, and when a region is done

Taken from `origin/design-catalog`, where both already worked.

**A difference is a word, not a number.** `gate.ts` buckets every measured difference with
`magnitudeOf({a, b, position})` into `much`, `noticeably` or `slightly` — positions by absolute pixels
(`slightShiftPx`, `nearPx`), sizes by absolute pixels _and_ ratio together, so a 4 px gap on a 20 px box
is not called the same thing as a 4 px gap on a 400 px box. The agent never reads "off by 7.3px". The
same rule that keeps pixels out of hints keeps them out of deltas.

**The escape budget already has a name: `pins`.** A row whose fix would hard-code a pixel size counts as
the `pins` magnitude, and the verdict's own sentence is: _"`much` rows differ much, `noticeably`
noticeably, `pins` pin a px size and `other` differ otherwise; all four must be 0."_ So the escape count
is not a new gate to invent — it is a magnitude, counted per region, and `done` requires it to be zero.

**Five verdicts, because "not done" has distinct causes an agent acts on differently:**

| verdict     | means                                                | what the agent does                                     |
| ----------- | ---------------------------------------------------- | ------------------------------------------------------- |
| `broken`    | a compile or runtime error: **nothing was measured** | fix the error; ignore every other row                   |
| `unsettled` | the page never settled, or nodes are missing from it | wait or render the missing nodes, then check again      |
| `not-yet`   | measured, and rows are left                          | fix the rows                                            |
| `stalled`   | no progress across the last two checks               | stop repeating; the rows left need a different approach |
| `done`      | every count is zero                                  | nothing                                                 |

`broken` and `unsettled` are the two this design was missing: `unbuilt | partial | done` cannot tell an
agent "your code does not compile, the rest of this report is meaningless".

**Not every node must be built.** `requiredOf` excludes nodes whose gate kind is `decoration`, so
decorative art never blocks `done`. Some rows only report and never block: a font-family row tells the
agent the family differs without failing the region, because the fix may not be in its hands.

## Decoration, and what must be built

Figma gives no mark for "this is decoration", so the reader derives it. From
`origin/design-catalog`'s `sources/structure.ts`, which is kept:

A node is decoration when it has no children, is not `TEXT`, is not the root, and any of:

- it is art (`ELLIPSE`, `BOOLEAN_OPERATION`, `VECTOR`) or a `GROUP`, and it leaves its parent's box
- it is art and it touches a `TEXT` sibling, or a sibling that has children — a blob behind a heading
- it is absolutely positioned, touches a sibling, and does not cover its parent (under 90% either way)

The mark then spreads through the subtree, so the children of a decoration are decoration.

This matters twice over: a decorative node never blocks `done`, and the collapse pass folds it into its
parent's paint stack instead of demanding an element for it. Get this wrong in either direction and the
plugin either nags about a blob forever, or silently ignores a real part of the design.

The same reader invents the structure Figma withholds: wrappers (`w:`) where children share a row or a
column that has no frame of its own, and layers (`l:`) where children overlap rather than flow. Those
implied nodes carry the same ids downstream as real ones, which is what lets a hint name a row the
designer never drew.

## What the old rules become as data

`origin/design-catalog` handed the agent fourteen prose rules with every design. That is the old shape:
prose cannot be queried, cannot be checked, and cannot be refused. The knowledge in them is real, so it
is kept — as hint kinds and fields, where a delta can verify it and the schema can refuse its violation.

| the old rule said                                                                                   | the vocabulary says                                                                                                                                                                                                                |
| --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| no `position: absolute`, no px on containers or text                                                | nothing in the schema can express either; `flow`, `fill` and `place` are the only placements                                                                                                                                       |
| a Figma stroke takes no space, so draw it as an `outline` with a negative offset, never a border    | `stroke` hint: `align: inside \| center \| outside`, `weight` as a token, `sides` for individual weights. The agent derives the CSS; the delta reads a border, an outline or a blur-less shadow as the stroke and compares the box |
| effects map one to one (inner, drop, layer-blur, background-blur)                                   | `effect` hint: a `layer` per effect with `kind`, offsets, blur, spread and a colour token, ordered                                                                                                                                 |
| an asset with no children is an `<img>` sized by ratio and a percentage, never px, never a data url | `media` hint, which already carries `as`, `ratio`, `size` and `fit`, and whose `size` union has no px member                                                                                                                       |
| an asset with children is a `background-image` at cover, with no tint of your own                   | `media` with `as: 'background'`, plus a `paint` stack that is empty of the agent's own layers                                                                                                                                      |
| a drawn control must work as that control                                                           | `control` hint: `role` and the `behaviours` the design implies, so the delta can check the element's role and keyboard surface instead of the prose being ignored                                                                  |
| `wrap: WRAP` keeps one line at the design width                                                     | `reflow` with `wrap` and `at`, already asserted in both directions                                                                                                                                                                 |
| a token-drift row is a flag, not work                                                               | a delta whose `honoured` is neither true nor false but `advisory`, so it reports and never blocks a verdict                                                                                                                        |
| a component row is cleared by rendering the component it names                                      | an `fom-src` edge: the node pairs with a call site, and the delta is unpaired-or-wrong-component, not a sentence                                                                                                                   |

Three hint kinds are therefore missing from the fourteen the package has: `stroke`, `effect` and
`control`. They are additions to the union, not prose, and each needs its delta to be checkable.

The two things that genuinely are per-design facts rather than standing knowledge — that implied nodes
(`w:`, `l:`) are groups the file does not have, and what a `reflow` tag's `minChildWidth` means — are
already fields on the nodes and hints that carry them, so they need no telling either.

## Between two checks

`design_check` answers for one region, but an agent that fixes nothing needs to be told so. From
`origin/design-catalog`'s `progress.ts` and `drift.ts`, both kept:

**A row has an identity across checks**: `[node, magnitude, text, width]`. With that, each check knows
which rows it `closed`, which it `opened`, and which it `kept` — and for a kept row, how many
consecutive checks it has survived. A row surviving three checks is the signal that the agent is
repeating itself.

**Which nodes started and stopped rendering** is carried too (`gained`, `lost`), because a fix that
renders one node by unrendering another looks like progress in the row count alone.

**The page is compared with itself, not only with the design.** The previous check's raster against this
one gives a changed ratio, clustered into regions, each region labelled with the design ids inside it
and capped with a `truncated` flag. From it comes the one sentence that makes `stalled` worth saying:
_"your edits since the last check changed no pixels."_ An agent told that stops guessing at the same
row and goes looking for why its edit had no effect.

This is what `Judge` needs to reach `stalled` at all, and it is why the verdict's inputs carry the last
two checks rather than only the current one.

**Drift is reported once, at its cause.** When many nodes are shifted the same way, naming each one is
noise: one wrong height at the top moves everything under it. `drift.ts` finds where the drift _grows_ —
the step between siblings — and names the node that introduced it, reporting a handful of causes instead
of a page of symptoms. The same instinct belongs in every delta: report the cause, not every node the
cause moved.

## Measuring

Three operational rules from `origin/design-catalog`, each of which was learned the hard way:

- **An edit that lands while the page is being measured voids the measurement.** The runner tracks an
  edit clock (`call.edits.updated()`) and re-measures when it moved, through `AsyncRetryer` from
  `@tanstack/pacer` rather than a hand-rolled loop, with the attempt budget raised only for that one
  cause. Without it a check reports the page as it was half an edit ago.
- **The plugin's own UI is hidden before a capture**, or it measures itself: the widget root, the
  effects layer, the overlay attribute and the conciv UI selector are all hidden for the shot.
- **A visible widget means one width only.** The widget covers part of the page, so a run with the
  widget shown measures the design width alone and the reflow assertions are skipped rather than failed.

`Measurer.read(widths)` stays batched, and the deadline stays on the call; these three rules are what
its implementation has to honour.

## How a hint is verified

A delta must prove the page _behaves_ as the design asks, not merely that its boxes landed in the right
place. `origin/design-catalog` settled this in `reflow.ts` and it is kept whole.

**A reflow hint is asserted in both directions, at two widths.**

- at or above the breakpoint, the children must stay on one line; if they stacked, the row reads
  "stacked too early"
- below it, the children must have flowed — `stack` means one under another, `wrap` means more than one
  line; if they stay on one line, the row reads "did not stack" or "did not wrap"

This is why the check cannot be satisfied by absolute positioning or by hard-coded sizes: whatever CSS
the agent wrote, the page has to reflow when it narrows. Reading the CSSOM for `display: flex` would be
weaker — it would accept a flex container that never wraps, and reject a grid that behaves correctly.

The CSSOM is still read, for the part behaviour cannot show: which declaration won, and whether the
value came from a token or a literal. Behaviour proves the mechanism; the CSSOM proves the vocabulary.

**Three page-level rules run at every width**, and each is a row of its own:

| rule                                           | the row                                                       |
| ---------------------------------------------- | ------------------------------------------------------------- |
| an element runs past the page                  | sticks out of the page; keep it inside the page width         |
| the page scrolls sideways                      | the page scrolls sideways; nothing may be wider than the page |
| two elements overlap whose design boxes do not | the pair, named, with what each one is                        |

## Spans and the query surface

Every engine-side step is an `Effect.fn('Design.<step>')`, named the way the rest of the engine names
them (`CodeModeJob.waitJob`, `ConfigSkillPlugin.load`): one span per service call and per machine run,
so a slow or failing stage is found by reading the trace rather than by guessing. A stage that fans out
annotates the span with what it fanned over (the region, the width, the edge kind, the node count). The
current plugin has two spans in the whole package; this one has a span per step.

Everything a stage decides is also **a row, queryable with CEL**, exactly as the current plugin's
`design_query` tool already works (`packages/plugins/design/src/tools/design-query.ts`,
`store/cel.ts`, `store/log-machine.ts`): a `from` source, a `where` predicate, a `select` expression,
`order`, `limit` and a `cursor`. The agent asks the store; it does not re-derive.

The sources this package writes, one per decision a stage makes:

| source        | one row per                         | carries                                                              |
| ------------- | ----------------------------------- | -------------------------------------------------------------------- |
| `targets`     | design on a route                   | project, route, design ref, tree                                     |
| `edges`       | relation                            | kind, both keys, cardinality, reason tag, confidence, margin, pinned |
| `ballots`     | candidate a vote considered         | candidate key, every scoring term, the total, won                    |
| `collapses`   | node folded into its parent's paint | node, parent, layer, the collapse score                              |
| `layouts`     | container the layout pass read      | axis, wrap, align, the layout score                                  |
| `widths`      | width the run decided to measure    | the width and what asked for it                                      |
| `resolutions` | value the resolver answered         | property, tier (token, intrinsic, escape), the name or the reason    |
| `deltas`      | hint checked against the page       | hint kind, target, honoured, what was observed                       |
| `verdicts`    | region judged                       | verdict, escapes, coverage, why                                      |
| `decisions`   | person or agent overriding a pair   | node, element, kind, who                                             |

So "which pairs sit between margin 0.05 and 0.1, and what share of them a decision later overruled" is
one query, not a scan — and that is the same question the calibration tables in the journal answer.

A row is written once, when the stage decides. Rows are current state, keyed by target: a later pass
replaces the rows under the anchor it re-paired. Nothing accumulates per run, because there are no runs.

## Storage

`PinStore` is the only service that persists anything. It follows the pattern the current design plugin
already uses (`packages/plugins/design/src/store/check-store.ts` on `origin/main`), so nothing here is
new machinery:

- drizzle `sqliteTable` schemas in `src/store/store-schema.ts`
- generated migrations in `src/store/migrations.gen.ts`, applied with `migrate` from
  `drizzle-orm/sqlite-core/effect/session` when the layer is built
- `SqliteClient` from `@effect/sql-sqlite-node`, `makeWithDefaults()` from
  `drizzle-orm/effect-sqlite-node`, exposed as a `Layer` over the `PinStore` tag
- the file lives at `join(ctx.storage.directory, 'store')`, per project, local to the machine
- dependencies `drizzle-orm` and `@effect/sql-sqlite-node`, both already in the catalog

The design keeps current state, not history, so there is no runs, rounds or artifacts table; the old
plugin had seventeen and most of them recorded history this design does not keep.

### The tables

A design on a route is a target, and edges hang off it. The target carries the text once; everything
below it keys on an integer.

| table      | key                                                                         | holds                                                                       |
| ---------- | --------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `targets`  | `target_id` integer, unique on `(project, route, design_file, design_node)` | the one place `project`, `route` and the design ref are stored              |
| `edges`    | `(target_id, kind, left_key, right_key)`                                    | cardinality, confidence, margin, pinned, the reason's tag, and `moved_from` |
| `ballots`  | `(target_id, kind, left_key, candidate_key)`                                | score and won, one row per candidate the vote considered                    |
| `openings` | `(project, file)`                                                           | the keyed JSX openings as json, and the git tree hash they were read at     |

Why it is shaped this way:

- **`targets` exists so the text is written once.** A page of 500 nodes would otherwise repeat
  `project`, `route` and the design ref 500 times, in the row and again in the primary-key index.
- **Ballots are rows, not a blob inside `reason`.** The calibration this design depends on asks "at
  margin 0.05 to 0.1, what share of pairs matched truth" — a query over scores. Inside a json column
  that cannot be asked without scanning every row, and calibration is the reason the benchmark exists.
  `reason` keeps its tag (`stamp`, `cascade`, `vote`, `name`, `carried`, `declared`) as a column; the
  vote's evidence lives in `ballots`.
- **`openings.keys` stays json.** It is read and written whole per file and never queried into, so a
  column per opening would buy nothing.
- **`left_key` and `right_key` need no model columns.** `kind` names both models in order, and
  `EdgeSchema` already refuses an edge whose sides contradict it.
- **A pin is `pinned = true` on an edge**, not a second table: the same row, the same key, one flag.

`project` and `tree` follow the convention the current plugin's tables already use
(`components(project, tree, id)`, `component_sites(project, tree, component_id)`): `tree` is the git
tree hash, so a working tree identifies itself.

Anything a person chooses, rather than the engine derives, does not belong here: per
`packages/plugins/AGENTS.md`, a plugin's saved state goes through the browser part's
`ctx.storage.store(key, {schema, initial, scope})`.

The `Catalog` and `Vocabulary` caches are derived data keyed by fingerprint and are not tables; they are
rebuilt when the fingerprint moves.

The queries this shape is cut for, and the only ones known today: every edge for a target (the read at
the start of `design_get` and `design_check`), the openings for one file (the identity carry), replacing
the edges under one anchor (the write after a pair), and the calibration query over `ballots`. A reader
that needs a fifth query may move this; nothing above is load-bearing beyond `PinStore`'s four methods.

## What is left to the builder

- The fields of `FomNode`, `DomNode`, `CssomNode`, `SrcNode`, `ComNode` and `Tolerances`.
- Which terms `Scorer` exposes beyond overlap, text, parent containment, kind and name.
- The recoverability of each `DesignError` case.
- Provisional thresholds (pin margin, demotion margin, deadline defaults) ship as named constants in
  one file. They are calibrated later against the labelled corpus in the `design-driver-journal`
  repository, which is not in this workspace and has to be fetched for that step.

## Open questions

None blocking. Decided during design: zod is the law; the old plugin stays until parity; the
interfaces change is done when the schema's refusals are tested; container queries are the default
stance with a viewport fallback; the catalog stays inside SRC; decorative placement uses percentages
before `escape`.
