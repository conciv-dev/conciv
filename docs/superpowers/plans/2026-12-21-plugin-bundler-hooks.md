# Plugin Bundler Hooks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A plugin declares its bundler side in its own definition — `hooks: defineBundlerHook((ctx) => …)` — the build lifts it out, and `ctx.bundler` on the engine part is deleted.

**Architecture:** `defineBundlerHook` is a marker function exported by `@conciv/frontend-plugin-api`. `experimental()` anchors on that import rather than on a property name, lifts the function handed to `ctx.inject` into the app-graph entry it already emits, and emits the remaining `ctx.transform`/`ctx.resolveId`/`ctx.load` registrations as a Node-side hook module. `@conciv/unplugin` loads that module as a Vite plugin and as a Turbopack loader, and orders every injected prelude by `enforce`. The engine's hook chain goes away with its last consumer.

**Tech Stack:** TypeScript, Vite 8 (`parseAst`, oxc), rolldown, unplugin, Next 16 + Turbopack, vitest, Playwright.

**Spec:** `docs/specs/plugin-bundler-hooks.md`

## Global Constraints

- Pre-release, v0, no external users: `ctx.bundler` is deleted outright, no shim, all call sites updated.
- No new dependency, and no babel: the AST work uses `parseAst` from vite, which the compiler already imports.
- Functions, not classes. No IIFEs. No `any`, `as` or `@ts-ignore`. No code comments.
- A plugin's code lives only in its own package under `packages/plugins/`.
- The emitted app-graph entry stays self-contained: no import statement, and no Solid, Effect, zod or `@conciv/*`.
- A changeset naming only `@conciv/*` packages (`@conciv/app` covers `@internal/*` that ship in the widget).
- `enforce` order: `pre`, then unset, then `post`; ties broken by the order the app's config lists plugins in.
- Test budgets are a review gate: follow `docs/agents/testing.md` rather than raising a counter.

## Review Focus

1. **A plugin that declares `hooks` but never calls `ctx.inject`** — the build must emit no app-graph entry and no prelude for it, rather than an empty file the host stages and imports. Pinned in Task 2.
2. **Two plugins both `enforce: 'pre'`, one reordered in the app's config** — the injected order must follow the config, deterministically, not the engine's list. Pinned in Task 4.
3. **A lifted hook that throws at build time** (a bad `transform`) — the build fails naming the plugin, rather than the app silently losing that plugin's page code. Pinned in Task 3.
4. **A hook that reaches for engine state** (`ctx.rpc`, a closure over an engine service) — must fail at the type level and, if written anyway, at build time with a message naming what is unavailable. Pinned in Task 1.
5. **A plugin whose `inject`ed function references a module-level local** — the lift carries it; already covered by the scope analysis landing on `feat/plugin-definition-split`, re-pinned here against the new anchor in Task 2.

---

### Task 1: The marker and its context type

**Files:**

- Create: `packages/frontend-plugin-api/src/bundler-hook.ts`
- Modify: `packages/frontend-plugin-api/package.json` (export `./bundler-hook` is NOT added — the symbol re-exports from the package root, see Interfaces)
- Modify: `packages/frontend-plugin-api/src/index.ts`
- Test: `packages/frontend-plugin-api/test/unit/bundler-hook.unit.test.ts`

**Interfaces:**

- Produces: `defineBundlerHook(declare: (ctx: BundlerHookContext) => void): BundlerHook`, exported from the package root, where `BundlerHook` is an opaque branded object the compiler recognises and the runtime never calls. `BundlerHookContext` is `{readonly id: string; readonly log: {error: (message: string, cause?: unknown) => void}; inject: (early: (ctx: EarlyContext) => void) => void; transform: (hook: (code: string, id: string) => string | null) => void; resolveId: (hook: (source: string) => string | null) => void; load: (hook: (id: string) => string | null) => void}`. `EarlyContext` is `{readonly id: string; readonly log: {error: (message: string, cause?: unknown) => void}}` and nothing else — no rpc, no storage, no options.
- Consumes: nothing.

- [ ] **Step 1: Write the failing test**

```ts
it('hands a declaration the hook context and returns a value the runtime does not call', () => {
  const seen: string[] = []
  const hook = defineBundlerHook((ctx) => {
    seen.push(typeof ctx.inject, typeof ctx.transform)
  })
  expect(seen).toEqual([])
  expect(Object.isFrozen(hook)).toBe(true)
})
```

- [ ] **Step 2: Run it and watch it fail**

Run: `pnpm vitest run test/unit/bundler-hook.unit.test.ts` in `packages/frontend-plugin-api`.
Expected: FAIL, `defineBundlerHook is not exported`.

- [ ] **Step 3: Implement `defineBundlerHook` in `packages/frontend-plugin-api/src/bundler-hook.ts`**

It keeps the declaration without calling it: the build reads the source, the runtime never runs it. Return a frozen marker carrying the declaration so a definition that reaches the widget unsplit is inert rather than wrong.

- [ ] **Step 4: Run the test and watch it pass**

- [ ] **Step 5: Add the type-level guard**

`EarlyContext` deliberately has no engine members. Add a `// @ts-expect-error`-free negative check as a `tsnapi` snapshot assertion instead: the exported type surface is what review reads.

- [ ] **Step 6: Commit**

```bash
git add packages/frontend-plugin-api/src/bundler-hook.ts packages/frontend-plugin-api/src/index.ts packages/frontend-plugin-api/test/unit/bundler-hook.unit.test.ts
git commit -m "feat(frontend-plugin-api): a plugin declares its bundler side with defineBundlerHook"
```

---

### Task 2: The compiler anchors on the marker

**Files:**

- Modify: `packages/frontend-plugin-api/src/vite.ts`
- Test: `packages/frontend-plugin-api/test/unit/experimental-split.unit.test.ts`

**Interfaces:**

- Consumes: `defineBundlerHook` from Task 1 — the compiler resolves its import specifier (`@conciv/frontend-plugin-api`) and the local name bound to it, then finds the `ctx.inject(...)` call inside that declaration.
- Produces: the emitted app-graph entry, unchanged in shape from what `feat/plugin-definition-split` emits (guarded call, `window.__concivEarly[id]` marker), with `id` taken from the definition rather than from `experimental({id})`.

- [ ] **Step 1: Write the failing tests**

Three cases, each a definition string in, emitted source out:

```ts
it('lifts the function handed to ctx.inject, with the module-level bindings it references', …)
it('emits nothing for a definition whose hooks never call ctx.inject', …)
it('takes the id from the definition, so experimental() needs no id option', …)
```

- [ ] **Step 2: Run them and watch them fail**

- [ ] **Step 3: Replace the property-name anchor with the marker anchor in `appGraphSource()`**

Resolve the import of `defineBundlerHook`, find its call, find `ctx.inject(fn)` within the declaration body, and hand `fn` to the existing scope analysis. The dependency-graph extraction is unchanged — only what identifies the node to lift changes.

- [ ] **Step 4: Delete the `id` option from `ExperimentalOptions` and read it from the definition**

- [ ] **Step 5: Run the tests and watch them pass; build `@conciv/plugin-viewport` and grep the artifact**

Expected: no import statement, no `solid-js`, `effect`, `zod` or `@conciv` in `dist/runtime-entry.js`.

- [ ] **Step 6: Commit**

---

### Task 3: The Node-side hooks are emitted and loaded

**Files:**

- Modify: `packages/frontend-plugin-api/src/vite.ts`
- Modify: `packages/unplugin/src/core/prelude.ts`
- Modify: `packages/unplugin/src/index.ts`
- Test: `packages/unplugin/test/unit/hooks.unit.test.ts`

**Interfaces:**

- Produces: `dist/bundler-hooks.js` beside `dist/runtime-entry.js`, a module whose default export registers the plugin's `transform`/`resolveId`/`load` against a passed registrar, and `loadBundlerHooks(file: string)` in `prelude.ts` returning them for the Vite plugin and for the Turbopack loader.
- Consumes: Task 2's emitter.

- [ ] **Step 1: Write the failing test** — a plugin whose `transform` throws fails the build with a message naming the plugin (Review Focus 3), and a plugin with no `transform` contributes no hook.

- [ ] **Step 2: Run it and watch it fail**

- [ ] **Step 3: Emit the hook module from the same declaration, in its own self-contained build**

Same reason as the app-graph half: the engine serves one file and a dangling chunk specifier takes the page down.

- [ ] **Step 4: Load it in unplugin for both paths** — the Vite plugin and the Turbopack loader already created in `feat/plugin-definition-split`.

- [ ] **Step 5: Run the test; build `@conciv/unplugin` and `@conciv/plugin-viewport`**

- [ ] **Step 6: Commit**

---

### Task 4: `enforce` orders the injected preludes

**Files:**

- Modify: `packages/unplugin/src/core/prelude.ts`
- Test: `packages/unplugin/test/unit/prelude.unit.test.ts`

**Interfaces:**

- Consumes: `preludeSpecifiers(plugins, root)`, which currently returns specifiers in config order with no regard to `enforce`.
- Produces: the same function, returning them sorted `pre`, unset, `post`, ties in config order; `enforce` read from the emitted app-graph entry's declaration.

- [ ] **Step 1: Write the failing test** — two plugins, both `pre`, reversed in the config, injected in the reversed order; one flipped to `post`, injected last (Review Focus 2).

- [ ] **Step 2: Run it and watch it fail**

- [ ] **Step 3: Sort in `preludeSpecifiers`**

- [ ] **Step 4: Run the test and watch it pass**

- [ ] **Step 5: Commit**

---

### Task 5: viewport, page and the e2e fixture adopt `hooks`

**Files:**

- Modify: `packages/plugins/viewport/src/plugin-experimental.tsx`, `packages/plugins/viewport/vite.config.ts`
- Modify: `packages/plugins/page/src/renderer.tsx`, `packages/plugins/page/src/runtime-entry.ts`
- Modify: `e2e/vite-react/plugin-sources/early-boom/*`
- Test: the suites that already exist on `feat/plugin-definition-split` (`e2e/vite-react/test/early.spec.ts`, `packages/plugins/viewport/test/unit/early-entry.unit.test.ts`)

**Interfaces:**

- Consumes: Tasks 1–4.
- Produces: no `beforeRegister` anywhere in the repo.

- [ ] **Step 1: Rewrite viewport's definition to `hooks: defineBundlerHook((ctx) => ctx.inject(() => install()))` and drop `experimental({id})`**

- [ ] **Step 2: Run `e2e/vite-react/test/early.spec.ts`** — the module-scope `MediaQueryList` still matches once at 390×844.

- [ ] **Step 3: Do the same for the page plugin's early half and the fixture**

- [ ] **Step 4: Run the suites; commit**

---

### Task 6: `ctx.bundler` is deleted

**Files:**

- Modify: `packages/plugins/design/src/index.ts:118`, `packages/plugins/tanstack/src/index.ts:52`
- Delete: `packages/backend-plugin-api/src/effect/bundler.ts`
- Modify: `packages/backend-app-api/src/core/plugin.ts:182`, `packages/unplugin/src/core/plugin-bundlers.ts:14`, `packages/errors/src/plugin-host.ts:60`
- Test: the design and tanstack suites that cover stamping and devtools

**Interfaces:**

- Consumes: Task 3's emitted hook module — design's stamping and tanstack's devtools hooks move into their definitions.

- [ ] **Step 1: Read both hooks and record what they close over**

design's closes over `keys`, `root`, `fs`, `react`; tanstack's over `ctx.location.directory`. Confirm each is configuration rather than live engine state before moving it; if any is not, stop and report — that is a spec question, not an implementation choice.

- [ ] **Step 2: Move each into its plugin's definition as `ctx.transform`**

- [ ] **Step 3: Run each plugin's suite**

- [ ] **Step 4: Delete the engine domain, its chain and its error, and update every call site**

- [ ] **Step 5: Typecheck the affected set; commit**

---

### Task 7: The spec's claims are pinned on Next

**Files:**

- Test: `apps/examples/nextjs-app` driven by the existing e2e harness

- [ ] **Step 1: Write the failing test** — on Next, a module-scope `MediaQueryList` matches once at 390×844, and a React prop override through the page plugin succeeds.

- [ ] **Step 2: Run it against a Turbopack dev server** (two starts; `rm -rf .next` after any loader change)

- [ ] **Step 3: Commit**

---

## Self-review

- **Spec coverage:** the ask (Task 1, 2, 5), what it replaces (Task 6), what it buys — one mechanism (3), Turbopack (3, 7), a real anchor (2), an honest `ctx` (1) — and the `enforce` decision (4). The cost paragraph's migration is Task 6. No section without a task.
- **Type consistency:** `BundlerHookContext` and `EarlyContext` are defined once in Task 1 and referenced by name afterwards; `preludeSpecifiers` keeps its signature through Task 4; `loadBundlerHooks` is introduced in Task 3 and used nowhere earlier.
- **Review Focus:** 1 → Task 2 Step 1 case two; 2 → Task 4 Step 1; 3 → Task 3 Step 1; 4 → Task 1 Steps 3 and 5; 5 → Task 2 Step 1 case one.
- **Proportion:** shorter than the spec, with no function bodies — signatures and test names only.
- **Known gap:** Task 6 Step 1 can stop the plan. If either hook turns out to need live engine state, `ctx.bundler` cannot be deleted for it, and that is a decision for the maintainer rather than a task.
