# Solid dev data in the page plugin — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The page plugin reads a Solid host's component tree, elements, props, signals and writes, on Solid 1 and Solid 2, without ever touching the widget's own Solid.

**Architecture:** A `solid/` folder in the page plugin, dynamically imported only when a Solid host is detected. Detection finds the host's own `solid-js` module through the URL its Vite dev server served, and the module arrives in the adapters as a value — nothing in that folder imports `solid-js`, so the widget's copy can never be mistaken for the host's. Two adapters behind one interface, chosen by capability (`DEV.getChildren` → v2, `DEV.writeSignal` → v1), and `operations.ts` calls whichever bridge the page has instead of calling the React bridge directly.

**Tech Stack:** Solid 1.9.20 and Solid 2.0.6, `@solidjs/vite-plugin` 3.0.1 for the v2 host, vitest browser mode, Playwright for the e2e hosts.

**Spec:** `docs/specs/solid-dev-data-design.md` (evidence: `docs/specs/solid-dev-data-probe.md`)

## Global Constraints

- Vite hosts only. webpack, rspack and Next Solid hosts are out of scope.
- Dev builds only. `DEV` is `undefined` in a production Solid build; nothing ships into a user's production bundle.
- No file under `src/solid/` may `import` `solid-js`, `solid-js/store` or `solid-js/web`, statically or dynamically by bare specifier. The host's module is passed in as a value. A static import binds the widget's own Solid.
- Never call a function held in `owner.value` (v1) to reach an element. Reading it early fires effects.
- Functions, not classes. No code exists for tests: no test-only export, option or branch.
- Component names from Solid 1 carry `vite-plugin-solid`'s `[solid-refresh]` prefix; strip it before it reaches a tool's answer.
- A PR touching `@internal/plugin-page` needs a changeset naming `@conciv/app`.

## Review Focus

1. A Solid host on a **production** build (`DEV === undefined`): detection must decline and the page must still answer React-shaped page tools, not throw. Test in Task 1.
2. A page with **both** React and Solid (a Solid host embedding a React island, or the reverse): the bridge choice must be deterministic and stated in the answer. Test in Task 4.
3. Attach **before any owner exists** (no interaction yet): `tree` must answer an empty tree with a reason, never "this is not a Solid page". Test in Task 2.
4. An element inside `For`/`Index`: v1 resolves one level coarse (`RowList`), v2 resolves exactly (`<Row>`); both must answer something and say which. Tests in Task 2 and Task 6.
5. The **widget's own** components must never appear in a host's tree. Test in Task 6, which runs with the widget mounted.

---

## File Structure

- `packages/frontend-plugin-api/src/page.ts` — add the `SolidTree` contract beside `ReactTree`.
- `packages/plugins/page/src/solid/detect.ts` — is this a Solid host, which major, which module URL.
- `packages/plugins/page/src/solid/attach.ts` — import the host module, install hooks, keep the owner buffer, pick the adapter.
- `packages/plugins/page/src/solid/adapter-v1.ts` — Solid 1 reads.
- `packages/plugins/page/src/solid/adapter-v2.ts` — Solid 2 reads.
- `packages/plugins/page/src/solid/types.ts` — the shared bridge interface and the untyped-owner aliases.
- `packages/plugins/page/src/solid/index.ts` — the lazy entry: detect, attach, return a bridge.
- `packages/plugins/page/src/framework.ts` — resolves the page's bridge once: React, Solid, or neither.
- `packages/plugins/page/src/operations.ts:378-425` — call the resolved bridge.
- `packages/plugins/page/src/renderer.tsx:179` — provide `SolidTree` when a Solid host was detected.
- `e2e/vite-solid2/` — the new Solid 2 host.
- `pnpm-workspace.yaml` — scope the `solid-js` override, add the `solid2` catalog.

---

### Task 1: Detection and the contract

**Files:**

- Create: `packages/plugins/page/src/solid/detect.ts`, `packages/plugins/page/src/solid/types.ts`
- Modify: `packages/frontend-plugin-api/src/page.ts` (after `ReactTree`, line 96)
- Test: `packages/plugins/page/test/it/solid-detect.it.test.ts`

**Interfaces:**

- Consumes: nothing.
- Produces: `type SolidHost = {major: 1 | 2; url: string}`; `detectSolidHost(): SolidHost | null`; `type SolidLocateResult = LocateResult & {exact: boolean}`; `type SolidBridge` in `types.ts` with `tree`, `locate`, `inspect`, `override`, `find`, `describe`, `elementByName` mirroring the names `operations.ts` already calls on `reactBridge`, with `locate` returning `SolidLocateResult | null`; `SolidTree` contract id `'conciv.page.solid'`.

- [ ] **Step 1: Write the failing test**

```ts
describe('detecting a Solid host', () => {
  it('finds the host module and its major on a Solid page', () => {
    const host = detectSolidHost()
    expect(host).not.toBeNull()
    expect(host!.major).toBe(1)
    expect(host!.url).toMatch(/solid-js/)
  })
  it('declines on a page with no Solid dev marker, which is what a production Solid build looks like', () => {
    // delete globalThis.Solid$$ for the span of this case, restore after: a prod
    // Solid bundle makes no globalThis write at all, so this is that page
    expect(detectSolidHost()).toBeNull()
  })
})
```

- [ ] **Step 2: Run it and watch it fail**

Run: `cd packages/plugins/page && pnpm vitest run test/it/solid-detect.it.test.ts`
Expected: FAIL, `detectSolidHost` is not exported.

- [ ] **Step 3: Implement `detectSolidHost(): SolidHost | null` in `src/solid/detect.ts`**

`globalThis.Solid$$ === true` is the gate: only a dev-build Solid writes it, and the widget's production bundle never does. The URL is the most recent `performance.getEntriesByType('resource')` name matching `/\/deps\/solid-js\.js/`, falling back to any `/solid-js.*\.js/` that is not the store or web entry. The major is left unresolved here; `attach.ts` decides it from the module's own shape.

- [ ] **Step 4: Run it and watch it pass**

Run: `cd packages/plugins/page && pnpm vitest run test/it/solid-detect.it.test.ts`
Expected: PASS

- [ ] **Step 5: Add `SolidTree` to `packages/frontend-plugin-api/src/page.ts`**

```ts
export interface SolidComponentInfo {
  readonly component: string
  readonly file: string | null
  readonly exact: boolean
}
export interface SolidTree {
  major(): 1 | 2
  describe(element: Element): SolidComponentInfo
  locate(element: Element): Promise<SolidLocateResult | null>
}
export const SolidTree = Contract.define<SolidTree, 'conciv.page.solid'>('conciv.page.solid')
```

`exact` is false when the answer came from a coarse mapping (a `For` row on v1), so a tool can say so.

- [ ] **Step 6: Gate and commit**

```bash
pnpm exec turbo run typecheck --filter=@internal/plugin-page --filter=@conciv/frontend-plugin-api
git add packages/plugins/page/src/solid packages/plugins/page/test/it/solid-detect.it.test.ts packages/frontend-plugin-api/src/page.ts
git commit -m "feat(plugin-page): detect a Solid host and declare its tree contract"
```

---

### Task 2: The Solid 1 adapter

**Files:**

- Create: `packages/plugins/page/src/solid/adapter-v1.ts`, `packages/plugins/page/src/solid/attach.ts`
- Test: `packages/plugins/page/test/it/solid-tree-v1.it.test.tsx`, fixture `packages/plugins/page/test/fixtures/solid-host.tsx`

**Interfaces:**

- Consumes: `SolidHost`, `SolidBridge` (Task 1).
- Produces: `attachSolid(host: SolidHost): Promise<SolidBridge>`; `makeV1Bridge(mod: unknown, owners: readonly unknown[]): SolidBridge`.

The package's own vitest browser run is a real Solid 1 host: it serves `solid-js` through `vite-plugin-solid`, so the fixture mounts a genuine tree and the adapter reads it the way it will read a user's page.

- [ ] **Step 1: Write the failing test**

Fixture `solid-host.tsx` exports `mountSolidHost(el: HTMLElement): () => void` rendering `App → Panel → RowList → For → Row`, with a signal in `App`, a signal and a store in `Panel`, and `data-probe-*` hooks on the rendered elements.

```tsx
describe('reading a Solid 1 host', () => {
  it('names the components, maps an element and writes a signal', async () => {
    const bridge = await attachSolid(detectSolidHost()!)
    const tree = await bridge.tree(document.body, addRef)
    expect(tree.nodes.map((n) => n.component)).toContain('Panel')
    expect(tree.nodes.some((n) => n.component.startsWith('[solid-refresh]'))).toBe(false)
    const located = await bridge.locate(screen.getByTestId('title'), addRef)
    expect(located!.component).toBe('Panel')
    expect(located!.exact).toBe(true)
    const row = await bridge.locate(screen.getByTestId('row-b'), addRef)
    expect(row!.exact).toBe(false)
    await bridge.override(screen.getByRole('button', {name: /count/i}), 'signal', [], 4242)
    expect(screen.getByRole('button', {name: 'Count is 4242'})).toBeInTheDocument()
  })
  it('answers an empty tree, with a reason, before any owner has been created', async () => {
    // attach against a freshly mounted host and read before interacting
    expect((await attachSolid(detectSolidHost()!)).tree(document.body, addRef)).resolves.toMatchObject({
      nodes: [],
      reason: 'no owners seen yet',
    })
  })
})
```

- [ ] **Step 2: Run it and watch it fail**

Run: `cd packages/plugins/page && pnpm vitest run test/it/solid-tree-v1.it.test.tsx`
Expected: FAIL, `attachSolid` is not exported.

- [ ] **Step 3: Implement `attachSolid` in `src/solid/attach.ts`**

Dynamic-import the detected URL with a variable specifier (never a bare one), read `DEV` off it, install `afterCreateOwner` into an owner buffer, and return `makeV1Bridge` when `DEV.writeSignal` is a function or `makeV2Bridge` when `DEV.getChildren` is. With no `DEV` at all, reject with the reason "host Solid is a production build".

- [ ] **Step 4: Implement `makeV1Bridge` in `src/solid/adapter-v1.ts`**

The tree is the union of the buffered owners and a `.owned` walk from each root, because `For` creates its rows through `createRoot` and they never reach `owner.owned`. A component owner is one whose `component` is a function; its name is `name ?? component.name`, with `[solid-refresh]` stripped. The element map takes only Nodes already present in `owner.value`, directly or in an array — a function there is skipped, never called, and the owner it belongs to is marked coarse. `locate` walks the element's ancestors to the first mapped Node, then up `.owner` to the nearest component. `inspect` reads `props` keys and `sourceMap` entries. `override` writes through `DEV.writeSignal`.

- [ ] **Step 5: Run it and watch it pass**

Run: `cd packages/plugins/page && pnpm vitest run test/it/solid-tree-v1.it.test.tsx`
Expected: PASS

- [ ] **Step 6: Gate and commit**

```bash
pnpm exec turbo run test --filter=@internal/plugin-page
git commit -am "feat(plugin-page): read a Solid 1 host's tree, elements and signals"
```

---

### Task 3: The Solid 2 adapter

**Files:**

- Create: `packages/plugins/page/src/solid/adapter-v2.ts`
- Test: none in this package — the workspace pins `solid-js` to 1.9.20, so no Solid 2 host can be mounted here. Task 6's e2e is this adapter's test. Say so in the commit message.

**Interfaces:**

- Consumes: `SolidBridge`, the attach-time module value.
- Produces: `makeV2Bridge(mod: unknown, owners: readonly unknown[]): SolidBridge`.

- [ ] **Step 1: Implement `makeV2Bridge` in `src/solid/adapter-v2.ts`**

The tree comes from `DEV.getChildren`/`DEV.getParent` walked from the root reached by climbing a buffered owner; a component is an owner whose `_name` matches `/^</`. The element map is built from `_devElement` only, which resolves rows exactly, so every answer is `exact: true`. `describe` returns `_name` and `_loc`; the trail comes from `OBSERVE.ownerPath`. `inspect` reads `DEV.getSignals`. `override` writes through `DEV.setSignal`.

- [ ] **Step 2: Typecheck and commit**

```bash
pnpm exec turbo run typecheck --filter=@internal/plugin-page
git commit -am "feat(plugin-page): read a Solid 2 host through its DEV getters, proven by the vite-solid2 e2e"
```

---

### Task 4: Choosing the page's bridge

**Files:**

- Create: `packages/plugins/page/src/framework.ts`
- Modify: `packages/plugins/page/src/operations.ts:378-425` (`locate`, `inspect`, `override`, `tree`, `find`), `packages/plugins/page/src/react.ts` (export its bridge object under the shared interface)
- Test: `packages/plugins/page/test/it/framework.it.test.tsx`

**Interfaces:**

- Consumes: `attachSolid`, `detectSolidHost`, `reactBridge`.
- Produces: `pageBridge(): Promise<{kind: 'react' | 'solid'; bridge: SolidBridge} | null>`, memoized per page.

- [ ] **Step 1: Write the failing test**

```tsx
describe('choosing the framework bridge', () => {
  it('picks Solid on a Solid page and says so', async () => {
    expect((await pageBridge())!.kind).toBe('solid')
  })
  it('prefers React when the page has a React root as well', async () => {
    // mount a React root beside the Solid host
    expect((await pageBridge())!.kind).toBe('react')
  })
})
```

React wins a mixed page: that is the existing behaviour for every host conciv supports today, and the answer names the kind so a tool can report it.

- [ ] **Step 2: Run it and watch it fail**

Run: `cd packages/plugins/page && pnpm vitest run test/it/framework.it.test.tsx`
Expected: FAIL, `pageBridge` is not exported.

- [ ] **Step 3: Implement `pageBridge` in `src/framework.ts`, and route the five operations through it**

Each operation's failure message takes the kind: `no React fiber: …` stays for React, and a Solid page says `no Solid owner: the element may be outside a Solid tree, or nothing has updated since conciv attached`.

- [ ] **Step 4: Run the package suite**

Run: `pnpm exec turbo run test --filter=@internal/plugin-page`
Expected: PASS, no existing React case changed.

- [ ] **Step 5: Commit**

```bash
git commit -am "refactor(plugin-page): page operations call the bridge the page's framework provides"
```

---

### Task 5: Providing `SolidTree`, lazily

**Files:**

- Modify: `packages/plugins/page/src/renderer.tsx:179`, `packages/plugins/page/README.md`
- Test: `packages/plugins/page/test/unit/solid-lazy.unit.test.ts`

**Interfaces:**

- Consumes: `pageBridge` (Task 4).
- Produces: nothing new.

- [ ] **Step 1: Write the failing test**

```ts
it('keeps the Solid folder out of the eager entry', async () => {
  const entry = await readFile(new URL('../../dist/builtins.js', import.meta.url), 'utf8')
  expect(entry).not.toContain('afterCreateOwner')
})
```

- [ ] **Step 2: Run it and watch it fail**

Run: `cd packages/plugins/page && pnpm vitest run test/unit/solid-lazy.unit.test.ts`
Expected: FAIL until the import is dynamic.

- [ ] **Step 3: Provide the contract in `renderer.tsx` beside `ctx.provide(ReactTree, …)`**

`ctx.provide(SolidTree, …)` only once `pageBridge()` answers `solid`; the `solid/` folder is reached through a dynamic `import('./solid/index.js')`.

- [ ] **Step 4: Document it in the package README**

One line under Side Effects: on a Solid dev host the plugin imports the host's own `solid-js` module and installs `DEV` hooks on it.

- [ ] **Step 5: Gate and commit**

```bash
pnpm exec turbo run test --filter=@internal/plugin-page
git commit -am "feat(plugin-page): a Solid host gets the SolidTree contract, loaded on demand"
```

---

### Task 6: The Solid 2 e2e host

**Files:**

- Create: `e2e/vite-solid2/` — `package.json`, `vite.config.ts`, `index.html`, `src/main.tsx`, `src/App.tsx`, `playwright.config.ts`, `test/solid-tree.spec.ts`, the three tsconfigs copied from `e2e/vite-solid`
- Modify: `pnpm-workspace.yaml` (the `solid-js` override and a new catalog)

**Interfaces:**

- Consumes: the whole bridge, through the page plugin as an agent reaches it.
- Produces: the only proof that Task 3 works.

- [ ] **Step 1: Scope the override and add the catalog in `pnpm-workspace.yaml`**

The blanket `solid-js: 1.9.20` override would drag this host back to Solid 1. Narrow it to `solid-js@^1: 1.9.20` — the same selector form the file already uses for `lodash-es@<4.18.0` — so a `^2` request resolves untouched, and keep the comment, extended with why a v2 host is the exception. Add:

```yaml
catalogs:
  solid2:
    solid-js: '^2.0.6'
    '@solidjs/web': '^2.0.6'
    '@solidjs/vite-plugin': '^3.0.1'
```

- [ ] **Step 2: Scaffold the host**

`e2e/vite-solid2/package.json` named `conciv-e2e-vite-solid2`, `"conciv": {"testBudget": 1}`, depending on `catalog:solid2` and `@conciv/it`, with `vite.config.ts` using `@solidjs/vite-plugin` plus the `conciv` plugin and `e2eDevEndpointDir`, exactly as `e2e/vite-solid/vite.config.ts` does. `src/App.tsx` renders the same `App → Panel → RowList → For → Row` shape as the v1 fixture, with `data-testid` on the title, a row, and the counter button. Note in the app's README that this page deliberately holds two Solid instances: the host's v2 and the widget's v1.

- [ ] **Step 3: Install and confirm the host really runs Solid 2**

Run: `pnpm install && cd e2e/vite-solid2 && node -e "console.log(require('solid-js/package.json').version)"`
Expected: a 2.x version. If it prints 1.9.20 the override is still catching it; fix Step 1 before going on.

- [ ] **Step 4: Write the failing e2e**

```ts
test('the page plugin reads the Solid 2 host and never the widget', async ({page}) => {
  await loginWidget(page)
  await expectWidgetBoots(page, collectFailures(page))
  await page.getByTestId('add').click()
  const located = await locateThroughPageTool(page, '[data-testid="row-b"]')
  expect(located.component).toBe('<Row>')
  expect(located.exact).toBe(true)
  expect(located.file).toMatch(/App\.tsx:\d+/)
  const tree = await treeThroughPageTool(page)
  expect(tree.map((n) => n.component)).toEqual(expect.arrayContaining(['<App>', '<Panel>', '<Row>']))
  expect(tree.some((n) => /conciv/i.test(n.component))).toBe(false)
})
```

`locateThroughPageTool` and `treeThroughPageTool` call the page plugin's own `locate` and `tree` operations the way an agent does. If no helper exists in `@internal/e2e-utils`, add one there rather than reaching into the plugin from the test; it is the first e2e to drive a page operation, so the helper belongs beside `loginWidget`.

- [ ] **Step 5: Run it and watch it fail, then pass**

Run: `pnpm exec turbo run build --filter=@conciv/app && pnpm --filter conciv-e2e-vite-solid2 test:e2e`
Expected: FAIL first (the host does not exist / the bridge answers nothing), PASS once Task 3's adapter is wired.

- [ ] **Step 6: Commit**

```bash
git add e2e/vite-solid2 pnpm-workspace.yaml
git commit -m "test(e2e): a Solid 2 host proves the page plugin reads its tree exactly"
```

---

### Task 7: Changeset and the v1 e2e case

**Files:**

- Create: `.changeset/<name>.md`
- Modify: `e2e/vite-solid/test/widget.spec.ts`

- [ ] **Step 1: Add the v1 case to the existing Solid host**

The same assertion as Task 6, with the v1 expectations: `component` is `Panel` for the title, and a `For` row answers `exact: false`.

- [ ] **Step 2: Run both Solid hosts**

Run: `pnpm --filter conciv-e2e-vite-solid test:e2e && pnpm --filter conciv-e2e-vite-solid2 test:e2e`
Expected: PASS

- [ ] **Step 3: Write the changeset naming `@conciv/app`**

Run: `pnpm conciv-publish check-changesets --require-coverage --base origin/main`
Expected: no missing coverage.

- [ ] **Step 4: Commit**

```bash
git commit -am "test(e2e): the Solid 1 host asserts the coarse row answer"
```
