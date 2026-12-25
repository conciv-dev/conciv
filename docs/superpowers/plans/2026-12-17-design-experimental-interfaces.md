# design-experimental interfaces Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Create `packages/plugins/design-experimental` holding the complete interface surface of the new design plugin — the zod hint vocabulary, the model and edge types, every service tag and every machine signature — with no runtime.

**Architecture:** One private package. zod is the law: the hint vocabulary is the tools' output schema, and inside it `z.number()` appears only in `escape.ts` and `reflow.ts`. Services are Effect `Context.Service` tags with no Layers; machines are exported function _types_ with no bodies. Tests prove what the schema refuses, not what any implementation does.

**Tech Stack:** TypeScript, zod (catalog), effect (catalog), vitest, tsdown, tsnapi.

**Spec:** `docs/specs/design-plugin-interfaces.md`

## Global Constraints

- Package name `@conciv/plugin-design-experimental`, `"private": true`, no `publishConfig`, no changeset.
- Functions only, no classes. No IIFEs. No code comments anywhere.
- No `any`, no `as`, no `@ts-ignore`.
- Imports in three sorted groups. Files under 600 lines.
- Dependencies come from the catalog (`"zod": "catalog:"`, `"effect": "catalog:"`); no new dependency is added.
- Inside `src/hints/`, `z.number()` and `z.number().int()` appear only in `escape.ts` and `reflow.ts`: every other hint field is a token, a relation, a percentage string or a ratio string. Outside `src/hints/` a number is a number (`confidence`, `margin`, a ballot score, a count), which is why the test that guards the invariant scopes itself to `src/hints/`.
- Spacing, size and icon rules of `packages/uno-preset/README.md` do not apply: this package ships no CSS.
- `packages/plugins/design` is not touched by any task in this plan.

## Review Focus

Inputs the spec implies that no task's own deliverable would otherwise exercise. Each has its test added to the task that owns the code.

- A `why` that is whitespace only passes `z.string().min(1)` but tells the agent nothing — `escape`, `bleed`, `setup`. (Task 6)
- `escape.px` of `NaN` or `Infinity` parses as a number and reaches the agent as a CSS value. (Task 6)
- `reflow.at` of `0` or a negative width names a breakpoint that cannot exist. (Task 4)
- A percentage string that is not a percentage (`"40"`, `"40px"`) in `place.x` and `media.size`. (Task 5)
- A `Ref` with an empty `key`, or a `kind`/`left.model` pair that contradicts the edge kind (`fom-com` whose `left` is `dom`). (Task 2)

---

### Task 1: The package skeleton

**Files:**

- Create: `packages/plugins/design-experimental/package.json`
- Create: `packages/plugins/design-experimental/tsconfig.json`
- Create: `packages/plugins/design-experimental/tsconfig.build.json`
- Create: `packages/plugins/design-experimental/tsdown.config.ts`
- Create: `packages/plugins/design-experimental/vitest.config.ts`
- Create: `packages/plugins/design-experimental/README.md`
- Create: `packages/plugins/design-experimental/src/index.ts`
- Test: `packages/plugins/design-experimental/test/unit/api.unit.test.ts`

**Interfaces:**

- Consumes: nothing.
- Produces: the package `@conciv/plugin-design-experimental` with a single entry `./dist/index.js`, and `src/index.ts` as the one place later tasks re-export from.

- [ ] **Step 1: Write the API snapshot test**

```ts
import {fileURLToPath} from 'node:url'
import {snapshotApiPerEntry} from 'tsnapi/vitest'
import {describe} from 'vitest'

describe('the public API', () => {
  snapshotApiPerEntry(fileURLToPath(new URL('../..', import.meta.url)))
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm vitest run test/unit/api.unit.test.ts` in the package.
Expected: FAIL — the package does not build yet.

- [ ] **Step 3: Write the package files**

`package.json` copies the shape of `packages/plugins/try-it/package.json` with these differences: `"private": true`, no `publishConfig`, no `files`, dependencies `effect`, `evlog`, `zod`, `@conciv/types` and `@conciv/errors` only, devDependencies `@internal/tsconfig`, `@internal/vitest-config`, `tsdown`, `tsnapi`, `typescript`, `vitest`, `@types/node`, and `"conciv": {"testBudget": 34}`, the number of tests this plan adds in total, set once here so no later task fails the budget gate. `tsconfig.json` extends `@internal/tsconfig/tsconfig.node.json`. `tsdown.config.ts` has `entry: ['src/index.ts']`, `platform: 'node'`, `tsconfig: 'tsconfig.build.json'`, `dts: true`, `exports: true`. `vitest.config.ts` is `defineConfig({plugins: [concivTest({})]})` from `@internal/vitest-config/conciv-test`. `src/index.ts` exports nothing yet beyond a type-only re-export added by Task 2. `README.md` states the package is the interface surface of the design plugin, that it is private and unpublished, and links `docs/specs/design-plugin-interfaces.md`.

- [ ] **Step 4: Install and verify**

Run: `pnpm install` at the root, then `TURBO_CONCURRENCY=70% pnpm exec turbo run test typecheck --filter=@conciv/plugin-design-experimental`
Expected: PASS, with the API snapshot written.

- [ ] **Step 5: Commit**

```bash
git add packages/plugins/design-experimental pnpm-lock.yaml
git commit -m "feat(plugin-design-experimental): the package skeleton and its API snapshot"
```

---

### Task 2: Models, refs and edges

**Files:**

- Create: `packages/plugins/design-experimental/src/model/ref.ts`
- Create: `packages/plugins/design-experimental/src/model/edge.ts`
- Create: `packages/plugins/design-experimental/src/model/tree.ts`
- Modify: `packages/plugins/design-experimental/src/index.ts`
- Test: `packages/plugins/design-experimental/test/unit/edge.unit.test.ts`

**Interfaces:**

- Consumes: Task 1's package.
- Produces: `Model`, `Ref`, `RefSchema`, `EdgeKind`, `EdgeKindSchema`, `Cardinality`, `EdgeReason`, `Ballot`, `Moved`, `Edge`, `EdgeSchema`, `edgeModels(kind: EdgeKind): readonly [Model, Model]`, `Tree<N>`, `Hashed`, `Fingerprint`, `Deadline`, `Partial<A>`, `Attached`, and `View` as the projection type `(input: {spine: Model; edges: readonly Edge[]}) => Tree<Attached>`. Types and values exactly as the spec's "Shared types", "Edges" and "Projections" sections.

- [ ] **Step 1: Write the failing tests**

```ts
describe('an edge', () => {
  it('refuses a model outside the five', () => {
    expect(RefSchema.safeParse({model: 'aom', key: 'x'}).success).toBe(false)
  })

  it('refuses an empty key', () => {
    expect(RefSchema.safeParse({model: 'fom', key: ''}).success).toBe(false)
  })

  it('refuses a kind outside the closed set', () => {
    expect(EdgeKindSchema.safeParse('cssom-src').success).toBe(false)
  })

  it('refuses sides that contradict the kind', () => {
    const edge = {
      kind: 'fom-com',
      left: {model: 'dom', key: 'a'},
      right: {model: 'com', key: 'b'},
      cardinality: 'one',
      reason: {by: 'stamp'},
      confidence: 1,
      margin: 1,
      pinned: true,
      moved: null,
    }
    expect(EdgeSchema.safeParse(edge).success).toBe(false)
  })

  it('names the two models of every kind', () => {
    expect(edgeModels('dom-cssom')).toEqual(['dom', 'cssom'])
  })

  it('pivots on any model', () => {
    const spine: Model = 'fom'
    const projection: View = (input) => ({root: rootOf(input), byKey: {}})
    expect(projection({spine, edges: []}).byKey).toEqual({})
  })
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `pnpm vitest run test/unit/edge.unit.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the model files**

`ref.ts` holds `Model`, `RefSchema` (`key` is `z.string().min(1)`) and `Ref` as `z.infer`. `edge.ts` holds the closed `EdgeKind` union, `edgeModels` as a lookup from kind to its two models, and `EdgeSchema` with a refinement that `left.model` and `right.model` equal `edgeModels(kind)` in order. `tree.ts` holds `Tree<N>`, `Hashed`, `Fingerprint` (branded string), `Deadline` and `Partial<A>`.

- [ ] **Step 4: Run tests and typecheck**

Run: `pnpm vitest run test/unit/edge.unit.test.ts` then `pnpm exec turbo run typecheck --filter=@conciv/plugin-design-experimental`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/plugins/design-experimental
git commit -m "feat(plugin-design-experimental): the five models, closed edge kinds and the shared types"
```

---

### Task 3: Amounts, tokens and the number guard

**Files:**

- Create: `packages/plugins/design-experimental/src/hints/amount.ts`
- Test: `packages/plugins/design-experimental/test/unit/amount.unit.test.ts`

**Interfaces:**

- Consumes: Task 2's `RefSchema`.
- Produces: `Token`, `TokenSchema` (`{token: string; as: string}` where `as` is the authored form), `Relation`, `RelationSchema` (`'remaining' | 'content' | 'min-content' | 'fit-content' | 'equal' | 'parent'`), `Amount`, `AmountSchema` (the union of the two), `Percent`, `PercentSchema` (a string matching `/^-?\d+(\.\d+)?%$/`), `Ratio`, `RatioSchema` (a string matching `/^\d+(\.\d+)? ?\/ ?\d+(\.\d+)?$/`), `Ch`, `ChSchema`, `IconStep`, `IconStepSchema` (`'icon-xs' | 'icon-sm' | 'icon-md' | 'icon-lg' | 'icon-xl'`).

- [ ] **Step 1: Write the failing tests**

```ts
describe('an amount', () => {
  it('takes a token with its authored form', () => {
    expect(AmountSchema.safeParse({token: 'space.4', as: 'gap-4'}).success).toBe(true)
  })

  it('takes a named relation', () => {
    expect(AmountSchema.safeParse('min-content').success).toBe(true)
  })

  it('refuses a number', () => {
    expect(AmountSchema.safeParse(16).success).toBe(false)
  })

  it('refuses a pixel string', () => {
    expect(AmountSchema.safeParse('16px').success).toBe(false)
  })

  it('refuses a token with no authored form', () => {
    expect(AmountSchema.safeParse({token: 'space.4', as: ''}).success).toBe(false)
  })
})

describe('a percent', () => {
  it.each(['40', '40px', '', 'auto'])('refuses %s', (value) => {
    expect(PercentSchema.safeParse(value).success).toBe(false)
  })

  it('takes 40%', () => {
    expect(PercentSchema.safeParse('40%').success).toBe(true)
  })
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `pnpm vitest run test/unit/amount.unit.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `amount.ts`**

No `z.number()` in this file.

- [ ] **Step 4: Run tests**

Run: `pnpm vitest run test/unit/amount.unit.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/plugins/design-experimental
git commit -m "feat(plugin-design-experimental): amounts are a token or a relation, never a number"
```

---

### Task 4: The layout hints

**Files:**

- Create: `packages/plugins/design-experimental/src/hints/flow.ts` (`Flow`, `Gap`, `Pad`, `Fill`, `Align`, `Bleed`)
- Create: `packages/plugins/design-experimental/src/hints/reflow.ts` (`Reflow`)
- Test: `packages/plugins/design-experimental/test/unit/layout-hints.unit.test.ts`

**Interfaces:**

- Consumes: Task 2's `RefSchema`, Task 3's `AmountSchema` and `RelationSchema`.
- Produces: `FlowSchema`, `GapSchema`, `PadSchema`, `FillSchema`, `AlignSchema`, `BleedSchema`, `ReflowSchema`, each with the fields the spec's "hint vocabulary" section lists, and their inferred types.

- [ ] **Step 1: Write the failing tests**

```ts
describe('the layout hints', () => {
  it("takes a row that wraps at its children's minimum", () => {
    const hint = {
      kind: 'flow',
      target: {model: 'fom', key: 'n1'},
      axis: 'row',
      wrap: 'at-child-min',
      align: 'center',
      justify: 'between',
    }
    expect(FlowSchema.safeParse(hint).success).toBe(true)
  })

  it('refuses a gap in pixels', () => {
    const hint = {kind: 'gap', target: {model: 'fom', key: 'n1'}, amount: 16, axis: 'both'}
    expect(GapSchema.safeParse(hint).success).toBe(false)
  })

  it('has no margin hint at all', async () => {
    const module = await import('../../src/hints/flow.js')
    expect(Object.keys(module).some((name) => name.toLowerCase().includes('margin'))).toBe(false)
  })

  it('pushes with auto rather than a margin value', () => {
    const hint = {kind: 'align', target: {model: 'fom', key: 'n1'}, push: 'auto'}
    expect(AlignSchema.safeParse(hint).success).toBe(true)
  })

  it('refuses a bleed with no reason', () => {
    const hint = {kind: 'bleed', target: {model: 'fom', key: 'n1'}, edge: 'inline', to: 'container', why: ''}
    expect(BleedSchema.safeParse(hint).success).toBe(false)
  })

  it('reflows on the container by default stance', () => {
    const hint = {
      kind: 'reflow',
      target: {model: 'fom', key: 'n1'},
      on: 'container',
      at: 390,
      becomes: 'column',
      order: null,
    }
    expect(ReflowSchema.safeParse(hint).success).toBe(true)
  })

  it.each([0, -390, 1.5])('refuses a breakpoint of %s', (at) => {
    const hint = {
      kind: 'reflow',
      target: {model: 'fom', key: 'n1'},
      on: 'container',
      at,
      becomes: 'column',
      order: null,
    }
    expect(ReflowSchema.safeParse(hint).success).toBe(false)
  })
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `pnpm vitest run test/unit/layout-hints.unit.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the two files**

`reflow.ts` is the only layout file with a number: `at` is `z.number().int().positive()`. `flow.ts` has none.

- [ ] **Step 4: Run tests**

Run: `pnpm vitest run test/unit/layout-hints.unit.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/plugins/design-experimental
git commit -m "feat(plugin-design-experimental): the layout hints, with no margin and no dimension"
```

---

### Task 5: The media, place, type and paint hints

**Files:**

- Create: `packages/plugins/design-experimental/src/hints/media.ts` (`Media`, `Place`)
- Create: `packages/plugins/design-experimental/src/hints/type.ts` (`Type`, `Paint`, `PaintLayer`, `LinesAtWidth`)
- Test: `packages/plugins/design-experimental/test/unit/media-hints.unit.test.ts`

**Interfaces:**

- Consumes: Task 2's `RefSchema`, Task 3's `TokenSchema`, `PercentSchema`, `RatioSchema`, `ChSchema`, `IconStepSchema`.
- Produces: `MediaSchema`, `PlaceSchema`, `TypeSchema`, `PaintSchema`, `PaintLayerSchema`, `LinesAtWidthSchema` and their inferred types, with the fields the spec lists. `PaintLayerSchema` is a tagged union of `solid`, `gradient`, `image` and `shadow`, each carrying tokens and never a hex value.

- [ ] **Step 1: Write the failing tests**

```ts
describe('the media hints', () => {
  it('sizes an icon beside text at 1em', () => {
    const hint = {
      kind: 'media',
      target: {model: 'fom', key: 'n1'},
      as: 'icon',
      ratio: null,
      size: '1em',
      fit: 'none',
      decorative: false,
    }
    expect(MediaSchema.safeParse(hint).success).toBe(true)
  })

  it('refuses a pixel size for art', () => {
    const hint = {
      kind: 'media',
      target: {model: 'fom', key: 'n1'},
      as: 'art',
      ratio: '3 / 2',
      size: '320px',
      fit: 'contain',
      decorative: true,
    }
    expect(MediaSchema.safeParse(hint).success).toBe(false)
  })

  it('places a badge half outside the top-end corner', () => {
    const hint = {
      kind: 'place',
      target: {model: 'fom', key: 'n1'},
      at: 'top-end',
      overhang: 'half',
      x: null,
      y: null,
      anchor: null,
    }
    expect(PlaceSchema.safeParse(hint).success).toBe(true)
  })

  it('places a decorative shape by percentage when no corner fits', () => {
    const hint = {
      kind: 'place',
      target: {model: 'fom', key: 'n1'},
      at: null,
      overhang: 'inside',
      x: '40%',
      y: '23%',
      anchor: null,
    }
    expect(PlaceSchema.safeParse(hint).success).toBe(true)
  })

  it('refuses a place with neither a corner nor percentages', () => {
    const hint = {
      kind: 'place',
      target: {model: 'fom', key: 'n1'},
      at: null,
      overhang: 'inside',
      x: null,
      y: null,
      anchor: null,
    }
    expect(PlaceSchema.safeParse(hint).success).toBe(false)
  })

  it('refuses a place whose x is not a percentage', () => {
    const hint = {
      kind: 'place',
      target: {model: 'fom', key: 'n1'},
      at: null,
      overhang: 'inside',
      x: '40',
      y: '23%',
      anchor: null,
    }
    expect(PlaceSchema.safeParse(hint).success).toBe(false)
  })

  it('trims the half-leading rather than offering a margin', () => {
    const hint = {
      kind: 'type',
      target: {model: 'fom', key: 'n1'},
      token: {token: 'text.display', as: 'text-display'},
      measure: '24ch',
      lines: null,
      trim: 'cap-alphabetic',
    }
    expect(TypeSchema.safeParse(hint).success).toBe(true)
  })

  it('refuses a paint layer carrying a hex value', () => {
    const layer = {layer: 'solid', color: '#0b0b0b'}
    expect(PaintLayerSchema.safeParse(layer).success).toBe(false)
  })
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `pnpm vitest run test/unit/media-hints.unit.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the two files**

`PlaceSchema` carries a refinement: either `at` is set, or both `x` and `y` are. Neither file contains `z.number()`.

- [ ] **Step 4: Run tests**

Run: `pnpm vitest run test/unit/media-hints.unit.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/plugins/design-experimental
git commit -m "feat(plugin-design-experimental): media, place, type and paint hints"
```

---

### Task 6: The escape valve and the Hint union

**Files:**

- Create: `packages/plugins/design-experimental/src/hints/escape.ts` (`Escape`, `PaintedBy`, `Setup`)
- Create: `packages/plugins/design-experimental/src/hints/hint.ts` (the union)
- Test: `packages/plugins/design-experimental/test/unit/hint.unit.test.ts`

**Interfaces:**

- Consumes: every schema from Tasks 3 to 5.
- Produces: `EscapeSchema`, `PaintedBySchema`, `SetupSchema`, `HintSchema` (a discriminated union on `kind` over all fourteen kinds), `Hint`, and `HINT_KINDS` as the readonly list of kind strings.

- [ ] **Step 1: Write the failing tests**

```ts
describe('the escape valve', () => {
  it('takes a pixel with a reason', () => {
    const hint = {kind: 'escape', target: {model: 'fom', key: 'n1'}, property: 'rotate',
      px: 23, why: 'rotated art positioned off a curve'}
    expect(EscapeSchema.safeParse(hint).success).toBe(true)
  })

  it.each(['', '   ', '\n'])('refuses a reason of %j', (why) => {
    const hint = {kind: 'escape', target: {model: 'fom', key: 'n1'}, property: 'rotate', px: 23, why}
    expect(EscapeSchema.safeParse(hint).success).toBe(false)
  })

  it.each([Number.NaN, Number.POSITIVE_INFINITY])('refuses px of %s', (px) => {
    const hint = {kind: 'escape', target: {model: 'fom', key: 'n1'}, property: 'rotate', px, why: 'x'}
    expect(EscapeSchema.safeParse(hint).success).toBe(false)
  })
})

describe('the hint union', () => {
  it('holds every kind exactly once', () => {
    expect(new Set(HINT_KINDS).size).toBe(HINT_KINDS.length)
    expect(HINT_KINDS).toHaveLength(14)
  })

  it('refuses a kind it does not know', () => {
    expect(HintSchema.safeParse({kind: 'margin', target: {model: 'fom', key: 'n1'}}).success)
      .toBe(false)
  })
})

describe('the vocabulary', () => {
  it('admits a number in one file only', async () => {
    const files = await readdir(new URL('../../src/hints/', import.meta.url))
    const sources = await Promise.all(files.map((file) => readFile(..., 'utf8')))
    const withNumber = files.filter((file, index) => sources[index].includes('z.number('))
    expect(withNumber.toSorted()).toEqual(['escape.ts', 'reflow.ts'])
  })
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `pnpm vitest run test/unit/hint.unit.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the three files**

`why` is `z.string().trim().min(1)` wherever it appears, here and in `bleed`. `px` is `z.number().finite()`. `HintSchema` is `z.discriminatedUnion('kind', [...])`.

- [ ] **Step 4: Run tests**

Run: `pnpm vitest run test/unit/hint.unit.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/plugins/design-experimental
git commit -m "feat(plugin-design-experimental): the escape valve and the hint union"
```

---

### Task 7: The tool schemas

**Files:**

- Create: `packages/plugins/design-experimental/src/tools/schemas.ts`
- Test: `packages/plugins/design-experimental/test/unit/tools.unit.test.ts`

**Interfaces:**

- Consumes: `HintSchema`, `RefSchema`.
- Produces: `RegionSchema` (a `Ref` whose `model` is `fom`), `VerdictSchema` (`'unbuilt' | 'partial' | 'done'`), `DesignRefSchema` (`{file: string; node: string}`), `PageRefSchema`, `GetInputSchema`, `GetOutputSchema`, `CheckInputSchema`, `CheckOutputSchema`, with the fields the spec's "two tools" section lists, and their inferred types.

- [ ] **Step 1: Write the failing tests**

```ts
describe('the tool schemas', () => {
  it('takes a region that is a figma node', () => {
    expect(RegionSchema.safeParse({model: 'fom', key: '100-1110'}).success).toBe(true)
  })

  it('refuses a region in any other model', () => {
    expect(RegionSchema.safeParse({model: 'com', key: 'abc'}).success).toBe(false)
  })

  it('refuses a check with no region', () => {
    expect(CheckInputSchema.safeParse({page: null}).success).toBe(false)
  })

  it('answers partially with what is pending', () => {
    const output = {
      region: {model: 'fom', key: '100-1110'},
      verdict: 'partial',
      hints: [],
      honoured: [],
      unpaired: [],
      complete: false,
      pending: [{model: 'fom', key: '100-1114'}],
    }
    expect(CheckOutputSchema.safeParse(output).success).toBe(true)
  })

  it('refuses a complete answer that still lists pending work', () => {
    const output = {
      region: {model: 'fom', key: '100-1110'},
      verdict: 'done',
      hints: [],
      honoured: [],
      unpaired: [],
      complete: true,
      pending: [{model: 'fom', key: '100-1114'}],
    }
    expect(CheckOutputSchema.safeParse(output).success).toBe(false)
  })
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `pnpm vitest run test/unit/tools.unit.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `schemas.ts`**

The last test is a refinement: `complete` true requires `pending` empty.

- [ ] **Step 4: Run tests**

Run: `pnpm vitest run test/unit/tools.unit.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/plugins/design-experimental
git commit -m "feat(plugin-design-experimental): the design_get and design_check schemas"
```

---

### Task 8: The service tags

**Files:**

- Create: `packages/plugins/design-experimental/src/services/*.ts`, one file per service
- Create: `packages/plugins/design-experimental/src/errors/errors.ts`
- Test: `packages/plugins/design-experimental/test/unit/services.unit.test.ts`

**Interfaces:**

- Consumes: every type from Tasks 2 to 7.
- Produces: one `Context.Service` tag per service, named as the spec's "Services" table: `DesignSource`, `Stamper`, `Carrier`, `Catalog`, `Vocabulary`, `Measurer`, `Pairer`, `Scorer`, `Collapser`, `Resolver`, `PinStore`, `Judge`, each with the shape the spec gives. `designErrors` as a tagged union covering unreachable source, refused key, unparsed file, page gone and deadline passed. The placeholder node types `FomNode`, `DomNode`, `CssomNode`, `SrcNode`, `ComNode` and `Tolerances` are declared here with the fields the spec's model table names and nothing more.

- [ ] **Step 1: Write the failing test**

```ts
describe('the services', () => {
  it('has a tag for every service the spec names', async () => {
    const module = await import('../../src/services/index.js')
    expect(Object.keys(module).toSorted()).toEqual([
      'Carrier',
      'Catalog',
      'Collapser',
      'DesignSource',
      'Judge',
      'Measurer',
      'Pairer',
      'PinStore',
      'Resolver',
      'Scorer',
      'Stamper',
      'Vocabulary',
    ])
  })

  it('reaches the browser only through the measurer', async () => {
    const files = await readdir(new URL('../../src/services/', import.meta.url))
    const browserish = await filesMentioning(files, ['document', 'window', 'HTMLElement'])
    expect(browserish).toEqual(['measurer.ts'])
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm vitest run test/unit/services.unit.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the service files**

Each file holds one tag and the types its signature needs. No Layers. No function bodies.

- [ ] **Step 4: Run tests and typecheck**

Run: `pnpm vitest run test/unit/services.unit.test.ts` then `pnpm exec turbo run typecheck --filter=@conciv/plugin-design-experimental`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/plugins/design-experimental
git commit -m "feat(plugin-design-experimental): a tag per service and the error taxonomy"
```

---

### Task 9: The machine signatures and the entry

**Files:**

- Create: `packages/plugins/design-experimental/src/<folder>/<name>-machine.ts` for each row of the spec's "Machines" table
- Modify: `packages/plugins/design-experimental/src/index.ts`
- Modify: `packages/plugins/design-experimental/package.json` (raise `conciv.testBudget` to the number of tests this plan adds)
- Test: `packages/plugins/design-experimental/test/unit/machines.unit.test.ts`

**Interfaces:**

- Consumes: everything above.
- Produces: `Machine<In, Out>` and one exported function type per machine, named as the spec's table (`TreeMachine`, `CollapseMachine`, `LayoutMachine`, `WidthsMachine`, `KeyMachine`, `SiteMachine`, `ElementsMachine`, `AnchorMachine`, `PinMachine`, `TokenMachine`, `HintMachine`, `DeltaMachine`, `VerdictMachine`), each in its own folder. `src/index.ts` re-exports the hint vocabulary, the tool schemas, the model types, the service tags and the machine types.

- [ ] **Step 1: Write the failing test**

```ts
describe('the machines', () => {
  it('has a signature for every machine the spec names', async () => {
    const found = await machineFiles(new URL('../../src/', import.meta.url))
    expect(found.toSorted()).toEqual([
      'anchor-machine.ts',
      'collapse-machine.ts',
      'delta-machine.ts',
      'elements-machine.ts',
      'hint-machine.ts',
      'key-machine.ts',
      'layout-machine.ts',
      'pin-machine.ts',
      'site-machine.ts',
      'token-machine.ts',
      'tree-machine.ts',
      'verdict-machine.ts',
      'widths-machine.ts',
    ])
  })

  it('keeps every machine free of effect and of services', async () => {
    const sources = await machineSources(new URL('../../src/', import.meta.url))
    const importing = sources.filter(({text}) => text.includes("from 'effect'") || text.includes('../services/'))
    expect(importing).toEqual([])
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm vitest run test/unit/machines.unit.test.ts`
Expected: FAIL — no machine files.

- [ ] **Step 3: Implement the machine files and the entry**

Each file exports one type of the shape `(input: In, previous: Out | null) => Out`, where `In` and `Out` both extend `Hashed`. No bodies.

- [ ] **Step 4: Gate the package**

Run: `TURBO_CONCURRENCY=70% pnpm exec turbo run test typecheck build --filter=@conciv/plugin-design-experimental`, then `pnpm lint` and `fallow audit --format json --quiet --explain --gate-marker agent`
Expected: PASS, and the API snapshot updated with the full surface.

- [ ] **Step 5: Commit**

```bash
git add packages/plugins/design-experimental
git commit -m "feat(plugin-design-experimental): a signature per machine and the package entry"
```

---

## Notes for the executor

- No task registers a tool with the plugin API, writes a Layer, or implements a machine body. The first slice that does is a separate plan.
- If a test in Task 8 or 9 needs a helper to read files, write it in the test file; no test-only export is added to `src`.
- `packages/plugins/design` stays where it is and keeps working. Deleting it happens when the new package reaches parity, which is outside this plan.
