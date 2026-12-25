# Tools Without a Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A run that names no browser tab reaches every conciv tool that works off the dev server, and a tool that needs a page refuses by asking for one, naming the server, its address and what to do.

**Architecture:** The `inTab` option, the platform's schema injection and `placed` are deleted. A page tool declares an optional `tabId` in its own input and calls `tool.tab.get(input.tabId)`, which is the gate: it falls back to the call's own tab, never to the tab the user last looked at, marks the act, and raises the refusal that names the server and its address. The field stays optional so validation never preempts the refusal — a required field fails as "tabId: Required", which is the same unhelpful answer the issue reports. The engine stops sweeping every capability's `execute` into a `NO_TAB` throw for an unnamed run, and consents such a run like a named one. The tab list names each tab's server and the caller's own tab, and the hub's answer names every server it reached with the address to open.

**Tech Stack:** TypeScript, Effect 4.1.5 (engine only), zod 4, vitest, oxlint/oxfmt, turbo, pnpm.

**Spec:** `docs/specs/tools-without-a-page.md`

## Global Constraints

- Functions, not classes. No IIFEs. No code comments at all — lint deletes them.
- No module-level state, in product or test code. No `any`, no `as`, no `@ts-ignore`.
- No function takes more than 2 arguments; use one options object.
- Engine code is Effect code; the browser half never uses Effect. Read `node_modules/effect/AGENTS.md` — this is effect 4.1.5, not effect 3.
- A failure and a miss are different values; never collapse a failure into the shape a miss has.
- No test-only export, option or branch. No mocks; the real implementation or the fake engine from the test utilities. No sleeps.
- `testBudget` in a package.json rises only by exactly the cases added, with a per-case account in the commit body.
- zod validates every untrusted input where it enters.
- A changeset naming only `@conciv/*` packages is required for every published package touched (`pnpm conciv-publish check-changesets --require-coverage --base origin/main`).
- Pre-release, v0, no external users: reshape internal APIs freely and update all call sites; no back-compat shims.
- Branch names are `type/short-name`. Commit messages end with `Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>`. No Linear keys in commits — the repo is public.
- `fallow audit --format json --quiet --explain --gate-marker agent` before every commit; `warn` passes, `fail` blocks.

## Review Focus

- **Two dev servers on one root, a tab named on the wrong one.** The caller passes a real tab id to the engine that does not hold it; it must get `TAB_NOT_OPEN` naming the server it asked, not a refusal that reads as "no page is open anywhere". Test in Task 8.
- **No bundler bridge at all.** `bundler` is `BundlerBridge | undefined` (`host.ts:70`), so an engine started without one has no address. The no-page refusal must stay true and still name the root, saying it cannot name an address rather than printing an empty one. Test in Task 2.
- **A page open but not yet authorized.** The widget has not paired, so a tab exists and cannot be acted in. The refusal must carry the `TAB_NOT_AUTHORIZED` fix line, not "no page is open". Test in Task 4.
- **A tab that closes between the list and the call.** The agent read a real id a moment ago; `get` must fail `TAB_NOT_OPEN`, not succeed against a stale row. Test in Task 4.
- **A page tool that asks for no tab at all.** A plugin that never calls `get` is offered to an unnamed run and fails with its own error. That is the accepted floor, and a test pins it so the failure stays the tool's own and is not swallowed. Test in Task 7.

---

## File structure

| File                                                                      | Responsibility                                                                                          |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `packages/errors/src/ai.ts`                                               | The refusal catalog: the no-page, no-id and guidance texts, exported once and shared by engine and hub. |
| `packages/backend-plugin-api/src/effect/bundler.ts`, `promise/bundler.ts` | `BundlerDomain.urls`, the typed opening onto the bridge's addresses.                                    |
| `packages/backend-app-api/src/core/plugin/host.ts`                        | Builds `BundlerDomain` from the bridge; gains `urls`.                                                   |
| `packages/backend-app-api/src/core/tab.ts`                                | Tab resolution and the facts a refusal needs; `TAB_ID_DESCRIPTION` loses its "leave it out" promise.    |
| `packages/backend-plugin-api/src/effect/plugin.ts`, `promise/adapter.ts`  | `BrowserTabDomain.get`, the one accessor a page tool calls.                                             |
| `packages/backend-app-api/src/core/tool.ts`, `core/tool/runtime.ts`       | Deletes `placed`'s injection and strip; `Tool.Options` loses `inTab`.                                   |
| `packages/protocol/src/schema/tool.ts`                                    | `Tool.Options` and `Tool.Context` without `inTab`/`tab`.                                                |
| `packages/protocol/src/schema/browser-tab.ts`                             | `BrowserTab` names its server; `BrowserTabList` names the caller's tab.                                 |
| `packages/plugins/{page,tanstack,viewport,design,recorder}/src/**`        | Each page tool declares an optional `tabId` and calls `tool.tab.get`.                                   |
| `packages/backend-defaults/src/engine/runtime/tool-catalog.ts`            | Stops sweeping capabilities into a throw.                                                               |
| `packages/backend-defaults/src/engine/api/call-session.ts`                | Consents an unnamed run like a named one.                                                               |
| `packages/backend-defaults/src/engine/api/tab-rows.ts`                    | Rows carry their server and address.                                                                    |
| `packages/cli/src/engine-read.ts`, `src/hub.ts`                           | `servers` in the listing, with address; guidance from `@conciv/errors`.                                 |

Order: Task 1 (texts) → Task 2 (addresses) → Task 3 (`get`) → Task 4 (refusals) → Task 5-6 (tool inputs) → Task 7 (engine sweep and consent) → Task 8 (tab rows and hub).

---

### Task 1: The refusal texts

**Files:**

- Modify: `packages/errors/src/ai.ts:30-34`
- Test: `packages/errors/test/unit/ai.unit.test.ts`

**Interfaces:**

- Produces: `aiErrors.NO_PAGE_OPEN({root, address})`, `aiErrors.TAB_NOT_NAMED({tabs})`, and `export const NO_PAGE_OPEN_GUIDANCE: string`, which is the entry's own `fix` (`fix: NO_PAGE_OPEN_GUIDANCE`), so the sentences exist once and the hub imports the string without building an error to read it off. `address` is `string | null`; a null address omits the address sentence and keeps the root sentence.
- `aiErrors.NO_TAB` is deleted; `TAB_NOT_OPEN` and `TAB_NOT_AUTHORIZED` are unchanged.

- [ ] **Step 1: Write the failing tests**

```ts
it('names the root and the address when no page is open', () => {
  const error = aiErrors.NO_PAGE_OPEN({root: '/work/app', address: 'http://localhost:3000'})
  expect(error.message).toContain('/work/app')
  expect(error.message).toContain('http://localhost:3000')
  expect(error.message).toContain('a tool that needs no page')
})

it('keeps the root sentence when no address is known', () => {
  const error = aiErrors.NO_PAGE_OPEN({root: '/work/app', address: null})
  expect(error.message).toContain('/work/app')
  expect(error.message).not.toContain('null')
})

it('lists the open tabs when none was named', () => {
  expect(aiErrors.TAB_NOT_NAMED({tabs: 'tab_a, tab_b'}).message).toContain('tab_a, tab_b')
})
```

- [ ] **Step 2: Run them and watch them fail**

Run: `pnpm vitest run test/unit/ai.unit.test.ts` in `packages/errors`
Expected: FAIL, `NO_PAGE_OPEN` is not a function.

- [ ] **Step 3: Add the three entries to the catalog**

In `defineErrorCatalog('ai', …)`: `NO_PAGE_OPEN` status 409, message a function of `{root, address}`, `why` stating that a dev server is running with no page open, and `fix: NO_PAGE_OPEN_GUIDANCE`; `TAB_NOT_NAMED` status 409, message a function of `{tabs}`. Export `NO_PAGE_OPEN_GUIDANCE` as the agent-facing sentences the hub's listing repeats. Delete `NO_TAB`.

- [ ] **Step 4: Run the tests and the type check**

Run: `pnpm vitest run test/unit/ai.unit.test.ts` then `pnpm exec tsc -p tsconfig.json --noEmit`
Expected: PASS; tsc names every remaining `NO_TAB` call site, which later tasks delete.

- [ ] **Step 5: Commit**

```bash
git add packages/errors
git commit -m "feat(errors): a refusal that names the server, its address and what to do"
```

---

### Task 2: The dev server's addresses reach a plugin

**Files:**

- Modify: `packages/backend-plugin-api/src/effect/bundler.ts:34-38`, `packages/backend-plugin-api/src/promise/bundler.ts`, `packages/backend-app-api/src/core/plugin/host.ts:170-177`
- Test: `packages/backend-defaults/test/it/plugin-bundler.it.test.ts`

**Interfaces:**

- Consumes: `Bundler.BundlerBridge['urls']` (`packages/protocol/src/schema/bundler.ts:55`), already implemented by the vite bridge (`packages/unplugin/src/vite-bridge.ts:15`).
- Produces: `BundlerDomain.urls: () => Effect.Effect<{local: string[]; network: string[]}, EvlogError>`, and its promise-side mirror.

- [ ] **Step 1: Write the failing test**

```ts
it('answers the dev server addresses, and fails when no bundler is attached', async () => {
  await using engine = await startEngine({bundler: fakeBridge({local: ['http://localhost:3000/'], network: []})})
  expect(await engine.plugin.bundler.urls()).toMatchObject({local: ['http://localhost:3000/']})
  await using bare = await startEngine({})
  await expect(bare.plugin.bundler.urls()).rejects.toThrow(/dev server/)
})
```

- [ ] **Step 2: Run it and watch it fail**

Run: `pnpm vitest run test/it/plugin-bundler.it.test.ts` in `packages/backend-defaults`
Expected: FAIL, `urls` is not a function on the bundler domain.

- [ ] **Step 3: Add `urls` to the domain and the host**

In `host.ts`, beside `config` and `resolve`: `urls: () => readBundler(bundler, 'Unable to read the dev server addresses', (current) => current.urls())`. `readBundler` already turns an absent bridge into the declared failure (`host.ts:70-80`), so the no-bundler case needs no branch of its own.

- [ ] **Step 4: Run the test**

Run: `pnpm vitest run test/it/plugin-bundler.it.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/backend-plugin-api packages/backend-app-api packages/backend-defaults
git commit -m "feat(backend-plugin-api): a plugin can read the dev server addresses"
```

---

### Task 3: `tool.tab.get`, the one accessor

**Files:**

- Modify: `packages/backend-plugin-api/src/effect/plugin.ts:63-68`, `packages/backend-plugin-api/src/promise/adapter.ts:500-503`, `packages/backend-app-api/src/core/tab.ts`
- Test: `packages/backend-defaults/test/it/tabs.it.test.ts`

**Interfaces:**

- Consumes: `Tab.Service` (`backend-app-api/src/core/tab.ts`), `BundlerDomain.urls` from Task 2, the refusals from Task 1.
- Produces: `Tool.Context.tab: {get: (tabId?: BrowserTabId) => Effect.Effect<BrowserTab, Error>}`, replacing today's `Tool.Context.tab?: BrowserTab`. It hangs off the **call** context, beside `permission.assert`, because it needs `callId`, `sessionId`, `client` and `browserTabId`, which only a call has.
- `get(tabId)` resolves `tabId ?? context.browserTabId`, marks the act with `tabs.act({callId, tabId, sessionId, client})` — the call `placed` makes today at `core/tool.ts:92` — and never falls back to `tabs.latest()`. `browserTabs.byId` stays as the plain lookup that does not act.
- The in-page caller needs no change: `router.ts:78` resolves its tab from its own socket, `delivery.ts:127` puts it on the turn and `turn.ts:332` hands it to the call, so `context.browserTabId` is already its tab. `tabs.latest()` served only callers with no socket — the hub, the inbox wake and the abandoned-run sweep — and for the last two no page tool is in flight.

- [ ] **Step 1: Write the failing test**

```ts
it('resolves an open tab and marks it acted on', async () => {
  await using engine = await startEngine({})
  const page = await engine.openPage()
  expect(await engine.session.tool('toolbox_click').call({tabId: page.tabId})).toMatchObject({tab: page.tabId})
  expect(await engine.acting(page.tabId)).toBe(true)
})
```

- [ ] **Step 2: Run it and watch it fail**

Run: `pnpm vitest run test/it/tabs.it.test.ts` in `packages/backend-defaults`
Expected: FAIL, `get` is not a function.

- [ ] **Step 3: Implement `get` on the domain**

The resolution and the act move out of `placed` into one function in the Tool service layer that `get` calls, so there is one place a tab is resolved and `tabs.latest()` has no caller left. `placed` itself is deleted in Task 7.

- [ ] **Step 4: Run the test**

Run: `pnpm vitest run test/it/tabs.it.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/backend-plugin-api packages/backend-app-api packages/backend-defaults
git commit -m "feat(backend-plugin-api): a tool asks for its tab and the ask marks the act"
```

---

### Task 4: What `get` says when it cannot answer

**Files:**

- Modify: `packages/backend-app-api/src/core/tab.ts`
- Test: `packages/backend-defaults/test/it/tabs.it.test.ts`

**Interfaces:**

- Consumes: Task 1's refusals, Task 2's `urls`, Task 3's `get`.
- Produces: no new signature; `get`'s error channel now carries the four cases.

- [ ] **Step 1: Write the failing tests**

```ts
it('names the server and its address when no page is open', async () => {
  await using engine = await startEngine({bundler: fakeBridge({local: ['http://localhost:3000/'], network: []})})
  await expect(engine.session.tool('toolbox_click').call({})).rejects.toThrow(/http:\/\/localhost:3000/)
})

it('carries the authorize line when the only page is unauthorized', async () => {
  await using engine = await startEngine({})
  await engine.openPageWithoutAuthorizing()
  await expect(engine.session.tool('toolbox_click').call({})).rejects.toThrow(/6-digit code/)
})

it('fails tab.not_open for a tab that closed since the list', async () => {
  await using engine = await startEngine({})
  const page = await engine.openPage()
  await page.close()
  await expect(engine.session.tool('toolbox_click').call({tabId: page.tabId})).rejects.toThrow(/is not open/)
})
```

- [ ] **Step 2: Run them and watch them fail**

Run: `pnpm vitest run test/it/tabs.it.test.ts`
Expected: FAIL on the first two; the third may already pass through `tab.UNKNOWN` and must be made to fail `TAB_NOT_OPEN` with the tab named.

- [ ] **Step 3: Branch the refusal on what is true**

No tab open at all and none unauthorized → `NO_PAGE_OPEN({root, address})`, the address being the first `local` url from Task 2's `urls` or `null` when no bundler answers. An unauthorized page present → `TAB_NOT_AUTHORIZED`. A named tab absent while others are open → `TAB_NOT_OPEN`.

- [ ] **Step 4: Run the tests**

Run: `pnpm vitest run test/it/tabs.it.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/backend-app-api packages/backend-defaults
git commit -m "fix(backend-app-api): a tab that cannot be resolved says which fact is missing"
```

---

### Task 5: `page`, `tanstack` and `viewport` ask for their tab

**Files:**

- Modify: `packages/plugins/page/src/tools.ts:134-150`, `packages/plugins/tanstack/src/tools.ts:27,115-122`, `packages/plugins/viewport/src/tools.ts:59-62`
- Test: the three plugins' own `test/it/tools.it.test.ts`

**Interfaces:**

- Consumes: Task 3's `get`.
- Produces: 57 tool inputs each carrying an optional `tabId`. The field is one shared schema piece, `TabIdInput`, exported from `packages/protocol/src/schema/browser-tab.ts` so its brand and description are written once. `TAB_ID_DESCRIPTION` (`core/tab.ts:13-15`) stops promising "leave it out for the visible tab the user focused last" and says "the page this call came from, when it came from one".

- [ ] **Step 1: Write the failing test (one per plugin)**

```ts
it('refuses a page call that names no tab, and acts in the tab it is given', async () => {
  await using engine = await startEngine({plugins: [pagePlugin]})
  const page = await engine.openPage()
  await expect(engine.session.tool('page_click').call({selector: 'button'})).rejects.toThrow(/tabId/)
  expect(await engine.session.tool('page_click').call({tabId: page.tabId, selector: 'button'})).toMatchObject({
    ok: true,
  })
})
```

- [ ] **Step 2: Run them and watch them fail**

Run: `pnpm vitest run test/it/tools.it.test.ts` in each plugin
Expected: FAIL — the call without `tabId` succeeds today, resolved behind the tool.

- [ ] **Step 3: Declare the field and call `get`**

Each page tool's `input` gains `tabId: TabIdInput`; its body replaces `tool.tab.id` with the tab from `tool.tab.get(input.tabId)`, and its options lose `inTab: true`. `page_changes` (`page/src/tools.ts:159`), `tanstack_build_errors`, `tanstack_route_manifest` and `tanstack_server_fn_trace` are left alone; they reach no page.

- [ ] **Step 4: Run the tests**

Run: `pnpm vitest run test/it/tools.it.test.ts` in each of the three
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/plugins/page packages/plugins/tanstack packages/plugins/viewport packages/protocol
git commit -m "feat(plugins): a page tool asks for the tab it acts in"
```

---

### Task 6: `design` and `recorder` ask, and `design_check` stops guessing

**Files:**

- Modify: `packages/plugins/design/src/tools/design-check.ts`, `packages/plugins/design/src/check/page.ts:47-51`, `packages/plugins/recorder/src/tools.ts:40-50`
- Test: `packages/plugins/design/test/it/tools.it.test.ts`, `packages/plugins/recorder/test/it/tools.it.test.ts`

**Interfaces:**

- Consumes: Task 3's `get`, Task 5's `TabIdInput`.
- Produces: `design_check` and `recording_start` taking an optional `tabId` and calling `tool.tab.get`; `design/src/check/page.ts` taking the tab from its caller instead of reading `ctx.browserTabs.list()[0]`.

- [ ] **Step 1: Write the failing test**

```ts
it('measures the tab it was given, not the first one the engine lists', async () => {
  await using engine = await startEngine({plugins: [designPlugin]})
  const first = await engine.openPage('/one')
  const second = await engine.openPage('/two')
  const outcome = await engine.session.tool('design_check').call({tabId: second.tabId, region: REGION})
  expect(outcome.route).toBe('/two')
  expect(first.measured).toBe(false)
})
```

- [ ] **Step 2: Run it and watch it fail**

Run: `pnpm vitest run test/it/tools.it.test.ts` in `packages/plugins/design`
Expected: FAIL — it measures `/one`, the first tab listed.

- [ ] **Step 3: Thread the tab through**

`design_check` resolves with `tool.tab.get(input.tabId)` and passes the tab into `check/page.ts`, whose `served()` stops listing and picking. `design_get`, `design_status`, `design_query` and `design_components` are untouched. `recording_start` resolves with `get`; `stop`, `pull` and `get` are untouched.

- [ ] **Step 4: Run the tests**

Run: `pnpm vitest run test/it/tools.it.test.ts` in both plugins
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/plugins/design packages/plugins/recorder
git commit -m "fix(design): a check measures the tab it was given"
```

---

### Task 7: The engine stops refusing in advance, and consents the unnamed run

**Files:**

- Modify: `packages/backend-defaults/src/engine/runtime/tool-catalog.ts:19-33`, `packages/backend-defaults/src/engine/api/call-session.ts:173-174`, `packages/backend-defaults/src/code-mode.ts`, `packages/backend-app-api/src/core/tool.ts:85-94`, `packages/backend-app-api/src/core/tool/runtime.ts:23-24,167-181`, `packages/protocol/src/schema/tool.ts:52-62,151-152`
- Test: `packages/backend-defaults/test/it/mcp.it.test.ts`, `packages/backend-defaults/test/fixtures/plugins/toolbox/server.ts`

**Interfaces:**

- Consumes: Tasks 3-6.
- Produces: an unnamed run whose capability set is the session's own, and `Tool.Options` without `inTab`.

- [ ] **Step 1: Write the failing tests**

```ts
it('runs a tool that needs no page when the call names neither tab nor session', async () => {
  await using engine = await startEngine({plugins: [toolbox]})
  expect(await engine.outsideRun('return await external_toolbox_count({})')).toMatchObject({value: 0})
})

it('lets a page tool fail with its own refusal, naming the server', async () => {
  await using engine = await startEngine({
    plugins: [toolbox],
    bundler: fakeBridge({local: ['http://localhost:3000/'], network: []}),
  })
  expect(await engine.outsideRun('return await external_toolbox_click({tabId: "tab_missing"})')).toMatchObject({
    error: expect.stringContaining('http://localhost:3000'),
  })
})

it('asks the user before an unnamed run acts', async () => {
  await using engine = await startEngine({plugins: [toolbox], hubAccess: 'ask'})
  const run = engine.outsideRun('return await external_toolbox_count({})')
  expect(await engine.pendingCard()).toMatchObject({target: 'outside-session'})
  await engine.allow()
  expect(await run).toMatchObject({value: 0})
})
```

- [ ] **Step 2: Run them and watch them fail**

Run: `pnpm vitest run test/it/mcp.it.test.ts` in `packages/backend-defaults`
Expected: FAIL with the `NO_TAB` text on the first two, and no card on the third.

- [ ] **Step 3: Delete the sweep, the flag and the injection**

`outsideRunCapabilities` and `OUTSIDE_TOOL_CONTEXT` go; `engineCatalog` builds the catalog from the real capabilities, `askUi` excepted — asking the user happens in the panel of a page. `admitHub`'s `allow` becomes `kind === 'act' ? allow : allowed`. `placed`, `placement`, `inTabInputJsonSchema`, `Tool.Options.inTab`, `Tool.TabContext`, `tabs.latest()` and `toolErrors.IN_TAB_INPUT_NOT_OBJECT` are deleted with their call sites; `Tool.Context.tab` is now Task 3's accessor, not a `BrowserTab`. The call site at `core/tool.ts:150` loses its `flatMap` and calls `execute(tool, input, context)` directly. The `toolbox` fixture grows one pageless tool and one that asks for a tab.

- [ ] **Step 4: Run the tests and the package gate**

Run: `pnpm vitest run test/it/mcp.it.test.ts`, then `TURBO_CONCURRENCY=70% pnpm exec turbo run test typecheck --filter=@conciv/backend-defaults`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/backend-defaults packages/backend-app-api packages/protocol
git commit -m "fix(backend-defaults): a run with no page reaches every tool that needs none"
```

---

### Task 8: The listing names every server, its address, and whose tab is whose

**Files:**

- Modify: `packages/protocol/src/schema/browser-tab.ts:49-58`, `packages/backend-defaults/src/engine/api/tab-rows.ts`, `packages/backend-defaults/src/core/tool/plugin/tabs.ts`, `packages/cli/src/engine-read.ts`, `packages/cli/src/hub.ts`
- Test: `packages/cli/test/it/hub.it.test.ts`, `packages/backend-defaults/test/it/router.it.test.ts`

**Interfaces:**

- Consumes: Task 1's `NO_PAGE_OPEN_GUIDANCE`, Task 2's `urls`.
- Produces: `BrowserTab` carrying `server: {root, address}`; `BrowserTabList` carrying `callerTabId: BrowserTabId | null`; `TabsListing` carrying `servers` and `guidance`.
- Starts from commit `07bb256182` on `feat/list-tabs-servers`, which already adds `servers`, `serverRow`, `gatherTabs` and the docs; this task adds the address, the caller's tab, and swaps that branch's inline `NO_PAGE_OPEN_GUIDANCE` for the import from `@conciv/errors`.

- [ ] **Step 1: Write the failing tests**

```ts
it('names a reached server with no page open, with its address and the guidance', async () => {
  const listing = await hub.call('list_tabs', {})
  expect(listing).toMatchObject({
    tabs: [],
    servers: [{root: ROOT, address: 'http://localhost:3000/', pages: 0, unauthorized: 0}],
    unreachable: [],
    guidance: NO_PAGE_OPEN_GUIDANCE,
  })
})

it('tells the caller which open tab is its own', async () => {
  const page = await engine.openPage()
  expect(await page.session.tool('browser_tabs_list').call({})).toMatchObject({
    callerTabId: page.tabId,
    tabs: [{id: page.tabId, server: {root: ROOT}}],
  })
})

it('refuses a tab that belongs to another engine, naming the one asked', async () => {
  await expect(
    hub.call('execute_typescript', {tab: otherEngineTab, typescriptCode: 'return 1'}),
  ).resolves.toMatchObject({isError: true})
})
```

- [ ] **Step 2: Run them and watch them fail**

Run: `pnpm vitest run test/it/hub.it.test.ts` in `packages/cli`
Expected: FAIL — no `address`, no `callerTabId`, no `server` on a tab.

- [ ] **Step 3: Carry the server and the caller through**

`readTabRows` puts the root and the address on every page row, the address read once per listing through Task 2's `urls`. `browser_tabs.list` answers `callerTabId` from the call's own `browserTabId`, beside the `focusedTabId` it already answers. The hub's `serverRow` takes the address from the rows it already read.

- [ ] **Step 4: Run the gates**

Run: `TURBO_CONCURRENCY=70% pnpm exec turbo run test typecheck --filter=@conciv/cli --filter=@conciv/backend-defaults`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/protocol packages/backend-defaults packages/cli apps/site
git commit -m "feat(cli): the listing names every dev server, its address and whose tab is whose"
```

---

## Done

- `pnpm test:affected`, `typecheck:affected`, `build:affected` green on the branch.
- A live run in `apps/examples/tanstack-start`, which loads `@conciv/plugin-tanstack` and has the page plugin built in, with one dev server up and **no page open**, `execute_typescript` carrying neither `tab` nor `session`:
  - `external_tanstack_route_manifest({})` answers the route tree. It reads a generated file on the dev server and needs no page, so it must work. `external_tanstack_build_errors({})` and `external_page_changes({})` are the same case.
  - `external_page_click({selector: 'button'})` is refused, and the refusal names the project root and the address to open the app at.
  - Not `design_query`: the design plugin is experimental and that tool answers only from rows a prior graded run stored, so a pageless answer there would prove nothing about the gate.
