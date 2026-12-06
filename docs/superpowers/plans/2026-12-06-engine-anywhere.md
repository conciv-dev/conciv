# Engine Anywhere Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A plugin's engine part, and the real plugin host that runs it, load and run in a browser on in-memory layers, so the fake engine runs real plugins and the docs playground can run the page plugin.

**Architecture:** Code depends on Effect services (`FileSystem`, `Path`, `ChildProcessSpawner` and ours); Node APIs appear only in the engine's assembly, which provides the `@effect/platform-node` layers and the process's `pid` and `hostname`. Storage goes behind adapters (`KV`, a new `EventJournal`) with a drizzle layer for Node and a memory layer for the browser. The fake engine activates plugins through the same activation code the real engine uses.

**Tech Stack:** Effect 4.1.5 (`FileSystem`, `Path`, `Base64` from `effect/encoding`, `Layer`), drizzle-orm (Node layers only), oRPC, vitest (browser mode for e2e), oxlint plugin.

**Spec:** `docs/specs/engine-anywhere.md` (same branch). Read it first; this plan does not repeat its reasons.

## Global Constraints

- No SQLite and no wasm in the browser (maintainer, 2026-12-06).
- "use everything Effect or the adapter patterns ... provide whichever service depends on the env" (maintainer, 2026-12-06).
- Code that runs a plugin imports no Node module (`node:*`, `fs`, `path`, `os`, `crypto`, `util`, `url`, `fs/promises`, `buffer`), no Node-only package (`glob`), and reads `process` nowhere. Web standards both sides have are fine (`crypto.randomUUID()`, `crypto.subtle.digest`, `TextEncoder`, `URL`, `fetch`). What Effect already does is used, not rewrapped: `FileSystem.glob`, `Path`, `Equal.equals`, `Encoding`. No `*-node.ts` twins.
- Effect for waiting, timeouts, cancellation, resources and concurrency, fakes included.
- No plugin package exports test utils; no test-only option, export or branch in product code.
- AGENTS.md: functions not classes, no IIFEs, no `any`/`as`/`@ts-ignore`, no code comments, no raw `createSignal`/`createEffect`.
- Tests: real implementations, no mocks (`vi.fn`, `vi.mock`, ...), no sleeps; a raised `testBudget` carries the account from `docs/agents/testing.md` in the commit body.
- Every PR: `fallow audit --format json --quiet --explain --gate-marker agent` passes before each commit; `pnpm conciv-publish check-changesets --require-coverage --base origin/main` passes; gates run with `TURBO_CONCURRENCY=70%`.
- Each part below is one PR, in order; Part 4 is stacked on Part 3's branch (maintainer, 2026-12-06) and rebased on main once Part 3 merges. Parts do not reuse code from `feat/page-fake-engine` or `feat/fake-engine-page-tools`.

## Review Focus

1. A projector that dies inside a durable publish on the memory journal leaves the aggregate's sequence and events unchanged, as the drizzle transaction does. Pinned in Task 4.
2. `KV.scan` on the memory layer orders keys by code point and honours `prefix`, `after`, the limit clamp (1..1000, default 100) and `next` exactly as the drizzle layer does. Pinned in Task 4.
3. `symbolicate` still refuses a source path that resolves outside the project root (`PATH_OUTSIDE_ROOT`) after moving to `FileSystem.realPath`. Pinned in Task 5.
4. An image tool result's data URI is byte-identical after replacing `Buffer` with Effect's `Base64.encode` (`effect/encoding`). Pinned in Task 5.
5. The skill file listing on `FileSystem.glob` drops `.hidden` files or lists `node_modules` (the `glob` package's `dot`/`ignore` semantics vs Effect's `dot`/`exclude`). Pinned in Task 2 Step 1. A Node import creeping back is checked by the browser-bundle command in Tasks 2, 3 and 7 and by the browser journey in Task 8.

## The browser-bundle check (used by several tasks)

After `TURBO_CONCURRENCY=70% turbo run build --filter=@conciv/backend-app-api`, from the repo root:

```bash
E=$(ls -d node_modules/.pnpm/esbuild@*/node_modules/esbuild/bin/esbuild | tail -1)
$E packages/backend-app-api/src/core/plugin/host.ts --bundle --platform=browser --format=esm --outfile=/dev/null --log-limit=0 2>&1 | grep -c 'Could not resolve'
```

Today it prints a non-zero count (`node:path`, `node:util`, `fs`, `path`, `os`, `crypto`, `glob`). Expected after Task 2: `0`.

---

## Part 1 (PR 1): the plugin host loads in a browser

### Task 1: FSUtil, Global and EffectFlock on Effect services

**Files:**

- Modify: `packages/backend-app-api/src/util/fs-util.ts`: `FSUtil.layer` uses `FileSystem.FileSystem` and `Path.Path`; `resolve` with `path.resolve`; `windowsPath` and the case-insensitive `realPath` compare read `path.sep === '\\'` instead of `process.platform`; `scan` is removed from `Interface` and the layer; `contains` becomes `contains(path: Path.Path, parent: string, child: string): boolean` with `path.relative`/`path.isAbsolute`/`path.sep`
- Delete: `packages/backend-app-api/src/util/glob.ts` (its only user was `FSUtil.scan`; `core/filesystem/watcher.ts` imports `hasMagic` from `glob` itself and keeps it)
- Modify: `packages/backend-app-api/src/util/global.ts`: `layerWith` creates the four folders with `FileSystem.makeDirectory(dir, {recursive: true})` and needs `FileSystem.FileSystem`; no `fs`, no `Flock`
- Delete: `packages/backend-app-api/src/util/flock.ts`, and the "Flock.setGlobal was not called" entry in `packages/errors/src/filesystem.ts` (verify with `git grep` that nothing else names either)
- Modify: `packages/backend-app-api/src/util/effect-flock.ts`: paths with `Path.Path`; `crypto.randomUUID()` (global); the lock file name is the hex SHA-1 of the key from `crypto.subtle.digest('SHA-1', new TextEncoder().encode(key))` (same SHA-1 as `Hash.fast` today, so lock file names do not change); `layer` becomes `layer(owner: {readonly pid: number; readonly hostname: string})`; add `layerMemory`, one lock per key with `core/effect/keyed-mutex.ts`'s `KeyedMutex`, `dir` and `options` ignored
- Modify callers of `contains`: `core/config/plugin/source.ts`, `core/filesystem/watcher.ts`, `util/npm.ts`, backend-defaults `core/config/plugin/skill.ts` (each takes `Path.Path` from its Effect context and passes it down)
- Modify: `packages/backend-defaults/src/engine/runtime/plugin-runtime.ts`: `EffectFlock.layer({pid: process.pid, hostname: hostname()})` (`hostname` from `node:os`, allowed here: this is the assembly); `NodePath.layer` in the base layers beside `NodeFileSystem.layer`
- Modify: `packages/backend-app-api/test/utils/credential-store.ts`, `packages/backend-defaults/test/it/otlp.it.test.ts` (the new `layer` signatures; provide `NodePath.layer` where `FSUtil.layer` now needs it)

**Interfaces:**

- Produces: `FSUtil.Interface` without `scan`; `FSUtil.layer: Layer<FSUtil.Interface, never, FileSystem.FileSystem | Path.Path>`; `FSUtil.contains(path, parent, child)`; `Global.layerWith(input): Layer<Global.Interface, never, FileSystem.FileSystem>`; `EffectFlock.layer(owner)`, `EffectFlock.layerMemory`.

- [ ] **Step 1:** Run the browser-bundle check; record the count in the commit body.
- [ ] **Step 2:** Make the edits. `skill.ts` still calls `fs.scan` until Task 2: do Task 2's `skill.ts` listing change in this commit too, so the package typechecks.
- [ ] **Step 3:** `TURBO_CONCURRENCY=70% turbo run typecheck test --filter=@conciv/backend-app-api --filter=@conciv/backend-defaults`. Expected: pass (credential, npm install, skill and plugin-storage paths run on the real engine there).
- [ ] **Step 4:** Commit `refactor(backend-app-api): FSUtil, Global and EffectFlock run on Effect's FileSystem and Path; the unused Promise flock is deleted`.

### Task 2: the host, skill and bus load without Node

**Files:**

- Modify: `packages/backend-app-api/src/core/plugin/host.ts:1,20,106`: `storageDirectory` with the `Path.Path` service's `join`; `Credential` from `@conciv/protocol/schema/credential` (only `Credential.Id` is used)
- Modify: `packages/backend-app-api/src/core/skill.ts`: `dirname`/`basename` from `Path.Path`; the file listing (today `fs.scan('**/*', {cwd, absolute: true, include: 'file', dot: true, ignore: FSUtil.ignoreGlobs})`) is `fs.glob('**/*', {root: directory, exclude: FSUtil.ignoreGlobs, dot: true})`, each result joined to `directory` and kept only if `fs.isFile`; then the existing filter, sort and slice. `prepare` takes the `Path` service as a parameter; `toModelOutput` takes `directory`
- Modify: `packages/backend-defaults/src/core/tool/plugin/skill.ts` (pass `Path.Path` to `Skill.prepare`)
- Modify: `packages/backend-app-api/src/core/bus.ts:12,298`: `Equal.equals(SessionLegacy.event(definition.type, stored.data), encode())`
- Modify: `docs/agents/packages.md`: the rule from the spec's "The rule", in two or three lines

**Interfaces:**

- Consumes: Task 1's services.
- Produces: `PluginHost.make` and its closure free of Node imports; `PluginHost.make` requires `Path.Path`.

- [ ] **Step 1:** Pin the skill listing before changing it: in the backend-defaults journey that loads a skill folder's files (find it with `git grep -n "SKILL.md" packages/backend-defaults/test`), make the fixture folder hold a `node_modules/x.js` and a `.hidden` file, and assert the listed files include `.hidden` and exclude `node_modules/x.js`. Run it; it passes on today's `glob`.
- [ ] **Step 2:** Make the edits.
- [ ] **Step 3:** Run the browser-bundle check. Expected: `0`. If anything remains, it names the file: put it on services the same way and list it in the commit body.
- [ ] **Step 4:** `TURBO_CONCURRENCY=70% turbo run typecheck test --filter=@conciv/backend-app-api --filter=@conciv/backend-defaults` and `pnpm lint`. Expected: pass, the pinned skill assertion included.
- [ ] **Step 5:** Changeset `@conciv/backend-app-api` patch listing every changed API: `FSUtil.scan` removed (use `FileSystem.glob`), `FSUtil.contains(path, parent, child)`, `FSUtil.layer` and `Global.layerWith` need `FileSystem`/`Path`, `EffectFlock.layer(owner)` and `EffectFlock.layerMemory`, `Skill.prepare(fs, path, skill, files)`, `Skill.toModelOutput(skill, directory, files)`, `PluginHost.make` needs `Path`. Commit `refactor(backend-app-api): the plugin host loads in a browser`.

---

## Part 2 (PR 2): storage behind adapters

### Task 3: `EventJournal`, the bus's storage

**Files:**

- Create: `packages/backend-app-api/src/core/event/journal.ts` (service + interface, no drizzle import)
- Create: `packages/backend-app-api/src/core/event/journal-drizzle.ts` (`layerDrizzle`, today's queries from `bus.ts`, needs `Database.Service`)
- Modify: `packages/backend-app-api/src/core/bus.ts` (every `db` use goes through `EventJournal.Service`; `bus.ts` imports neither drizzle, `Database`, `EventTable`, `EventSequenceTable` nor `SessionTable`; `latestSequence`/`reserveSequence` exports are removed)
- Modify: `packages/backend-defaults/src/engine/runtime/permission-cards.ts:156` (`journal.latestSequence(id)` instead of `Bus.latestSequence(db, id)`; it runs inside that file's own `db.transaction`, which the drizzle journal joins because drizzle's transaction is ambient)
- Modify: `packages/backend-defaults/src/engine/runtime/plugin-runtime.ts` and every other place that builds `Bus.configured()` (grep `Bus.configured(`): provide `EventJournal.layerDrizzle` beside it
- Modify: `packages/backend-app-api/src/backend-app-api.ts` (export `EventJournal` and `EventJournalDrizzle`)

**Interfaces:**

- Produces, in `journal.ts`:

```ts
export interface StoredEvent {
  readonly id: string
  readonly aggregateID: string
  readonly seq: number
  readonly created: number
  readonly type: string
  readonly data: Record<string, unknown>
}
export interface Interface {
  readonly transaction: <A, E, R>(effect: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>
  readonly sequence: (
    aggregateID: string,
  ) => Effect.Effect<{readonly seq: number; readonly ownerID: string | null} | undefined>
  readonly latestSequence: (aggregateID: string) => Effect.Effect<number>
  readonly advance: (aggregateID: string, seq: number, ownerID?: string) => Effect.Effect<void>
  readonly setSequence: (aggregateID: string, seq: number) => Effect.Effect<void>
  readonly claim: (aggregateID: string, ownerID: string) => Effect.Effect<void>
  readonly eventAt: (aggregateID: string, seq: number) => Effect.Effect<StoredEvent | undefined>
  readonly locate: (eventID: string) => Effect.Effect<{readonly aggregateID: string; readonly seq: number} | undefined>
  readonly append: (events: readonly StoredEvent[]) => Effect.Effect<void>
  readonly read: (
    aggregateID: string,
    after: number,
    through: number,
    limit: number,
  ) => Effect.Effect<readonly StoredEvent[]>
  readonly remove: (aggregateID: string) => Effect.Effect<void>
  readonly sessionAlive: (sessionID: string) => Effect.Effect<boolean>
}
export const Service = Context.Service<Interface>('@conciv/EventJournal')
```

Mapping from `bus.ts` (line numbers as of the plan; after #1432 removed one import they are one lower, so find each by its query): `sequence` = :269-274; `latestSequence` = `latestSequence` :21-31; `advance` = :353-364 (upsert, `seq = max(old, new)`, owner set only when the row had none and `ownerID` is given); `setSequence` = :568-574 (batch upsert to `finalSeq`); `claim` = :643-650 and :301-306; `eventAt` = :288-293; `locate` = :330-335 and :535-540; `append` = :366-379 and :576; `read` = :716-727 (`seq > after AND seq <= through`, ascending, `limit`); `remove` = :629-636; `sessionAlive` = :202-207 (session row exists and `deletedAt` is null). `transaction` wraps exactly what `db.transaction` wraps today (:266, :506, :630).

- [ ] **Step 1:** Write `journal.ts` and `journal-drizzle.ts` with the queries moved verbatim.
- [ ] **Step 2:** Rewrite the `db` uses in `bus.ts` through the service. Behaviour must be identical, including which reads happen only when `persist` is on.
- [ ] **Step 3:** Run the browser-bundle check (expected `0`) and `TURBO_CONCURRENCY=70% turbo run typecheck test --filter=@conciv/backend-app-api --filter=@conciv/backend-defaults` (expected: pass; backend-defaults' engine suites run every durable path on the drizzle journal).
- [ ] **Step 4:** Commit `refactor(backend-app-api): the bus reads and writes events through EventJournal`.

### Task 4: memory layers and the storage parity journeys

**Files:**

- Create: `packages/backend-app-api/src/core/event/journal-memory.ts` (`layerMemory(options?: {readonly sessionAlive?: (sessionID: string) => Effect.Effect<boolean>})`, default `sessionAlive` answers `false`)
- Modify: `packages/backend-app-api/src/core/kv.ts` (add `layerMemory`, same `Interface`)
- Modify: `packages/backend-app-api/src/core/permission/saved.ts` (add `PermissionSaved.layerMemory`, same `Interface`: `list`, `add`, `update`, `remove`, with the drizzle layer's rules: `add` skips a row whose `(projectId, action, resource)` exists, `update` fails with `SAVED_NOT_FOUND` or `SAVED_CONFLICT` as the drizzle layer does; ids from `Identifier.Service`)
- Create: `packages/backend-defaults/test/it/storage-layers.it.test.ts`
- Modify: `packages/backend-defaults/package.json` (`testBudget` raised by the count `check-test-budget` reports, expected 6: three journeys over two layers; with the account)

**Interfaces:**

- Consumes: Task 3's `EventJournal.Interface`.
- Produces: `EventJournalMemory.layerMemory`, `KV.layerMemory`, `PermissionSaved.layerMemory` (exported from the barrel), used by Task 8.

Memory journal semantics: one `Ref` holding `{sequences: Map, events: Map<aggregateID, StoredEvent[]>, byId: Map}`, and one `Semaphore` of 1, as the engine's SQLite client has (`@effect/sql-sqlite-node` `SqliteClient.js:213-222`: one connection, `Semaphore.make(1)`, a transaction holds it). `transaction(effect)` takes the semaphore, snapshots the state, runs the effect, and restores the snapshot if it fails or is interrupted (`Effect.onExit`); a call made inside a transaction does not take the semaphore again (the transaction marks its fiber, for example with a `Context.Reference`), and a write outside any transaction takes it for that one write. So a rollback never drops another aggregate's writes. `durableLocks` in `bus.ts` still serializes each aggregate.

- [ ] **Step 1: Write the failing journeys** (both `describe`s run over `[['drizzle', drizzleLayers], ['memory', memoryLayers]]` with `describe.for`; `drizzleLayers` uses `openDb(tempDir(...))` and `DatabaseLayer.configuredClient`, `memoryLayers` uses the memory layers)
  - `describe('a durable aggregate on the %s journal')`, one `it` with consecutive steps, publishing a durable event definition declared in the test through the real `Bus.configured({persist: true})`:
    - two publishes give seq 0 and 1; `bus.log({aggregateID})` streams both, then `log.synced` with seq 1;
    - `bus.replay` of the seq-1 event with the same id and data is accepted and changes nothing (persist on);
    - `bus.replay` of seq 1 with different data dies with `INVALID_DURABLE_EVENT` "Replay diverged";
    - a projector registered with `bus.project` that dies on the third publish: the publish fails, `latestSequence` is still 1 and `bus.log` still has two events (Review Focus 1);
    - `bus.claim(aggregate, 'owner-a')`, then a strict-owner replay from `'owner-b'` dies with "Replay owner mismatch";
    - `bus.remove(aggregate)`: the log is empty and the next publish gets seq 0.
    - two aggregates: a publish on aggregate A whose projector waits on a `Deferred` is forked; a publish on aggregate B is forked; the `Deferred` is completed with a failure so A's projector dies; both fibers are joined: A failed, and B's event is in `bus.log` for B with seq 0 (a rollback of A never drops B's write). No sleeps: the order comes from the `Deferred`.
  - `describe('plugin storage on the %s KV layer')`, one `it`, table-driven with `it.for` over scan inputs where useful:
    - `set`/`get`/`remove` round trip;
    - keys `a`, `a/1`, `a/2`, `ab`, `b`, `\u{10FFFF}x`: `scan({prefix: 'a/'})` returns `a/1`, `a/2`; `scan({prefix: '', limit: 2})` returns the first two in code-point order and `next` = the second key; `scan({prefix: '', after: next})` continues; `scan({prefix: '', limit: 0})` returns one entry (clamp to 1); `scan({prefix: '', limit: 5000})` returns all (clamp to 1000) (Review Focus 2).
  - `describe('saved permissions on the %s layer')`, one `it` (`list` has no `orderBy` in the drizzle layer, so compare lists sorted by `action` then `resource`, never by position): `add` a project rule with two resources and a global rule (`ProjectId.global`); `list()` has three, `list({projectId})` has the project's two; `add` the same project rule again: still three (the unique index `permission_project_action_resource_idx` and `onConflictDoNothing`); `add` the global rule (`ProjectId.global`; `project_id` is NOT NULL) again: still three; `update` one project rule's resource and get it back; `update` it onto the other project rule's resource fails with `SAVED_CONFLICT`; `update` of an unknown id fails with `SAVED_NOT_FOUND`; `remove` takes one out.
- [ ] **Step 2:** Run `pnpm vitest run test/it/storage-layers.it.test.ts` in `packages/backend-defaults`. Expected: drizzle cases pass, memory cases fail (layers missing).
- [ ] **Step 3:** Implement the three `layerMemory`s.
- [ ] **Step 4:** Run it again. Expected: all pass. Then `TURBO_CONCURRENCY=70% turbo run typecheck test --filter=@conciv/backend-app-api --filter=@conciv/backend-defaults`.
- [ ] **Step 5:** Budget account in the commit body: the three journeys are new; no existing test runs the bus, KV or saved permissions on anything but the engine's own database, and the memory layers have no other user until Part 4. Changeset `@conciv/backend-app-api` minor ("EventJournal, and in-memory layers for KV, the event journal and saved permissions"). Commit `feat(backend-app-api): in-memory KV and event journal layers, checked against the drizzle ones`.

---

## Part 3 (PR 3): the page plugin on services, and the lint rule

### Task 5: page's engine part imports no Node module

**Files:**

- Modify: `packages/plugins/page/src/files.ts` (`FileSystem.makeDirectory(..., {recursive: true})`, `FileSystem.writeFile(..., {flag: 'wx'})`, `Path.join`/`Path.extname`, `crypto.randomUUID()`, the screenshot directory computed inside `save`)
- Modify: `packages/plugins/page/src/grabs.ts` (same files as today, `<root>/<CONCIV_STATE_DIR>/page/grabs/<id>.json`, through `FileSystem.makeDirectory`/`writeFileString(..., {flag: 'wx'})`/`rename`/`readFileString` and `Path.join`: `makeGrabStore(fs, path, root)`; `get` returns `null` for a missing or unparsable file as today. Not `ctx.storage`: a grab holds an image data URL, which stays out of the KV database, and the storage does not change)
- Modify: `packages/plugins/page/src/symbolicate.ts` (`makeSymbolicator` takes `FileSystem.FileSystem` and `Path.Path` from its Effect context; `readFileInRoot` with `FileSystem.realPath` + `FileSystem.readFileString`, `Path.resolve`/`Path.sep`, `Path.fromFileUrl(new URL(clean))` (an Effect) for `file://`; the inline source map with `Base64.decodeString` from `effect/encoding` (it returns a `Result`); a path outside the root still fails with `pageErrors.PATH_OUTSIDE_ROOT`, which `frames` turns into `null` as today, `symbolicate.ts:80`)
- Modify: `packages/plugins/page/src/tools.ts` (the `Buffer` import and the screenshot data URI: `Base64.encode(file.data)` from `effect/encoding`; find them by text, #1422 rewrote this file)
- Modify: `packages/plugins/page/src/page.ts` (`FileSystem.FileSystem` and `Path.Path` are taken from the plugin's context as `design.ts:42,118` does, and passed to `makeGrabStore`, `makeSymbolicator` and the file saving)
- Test: `packages/plugins/page/test/e2e/page.e2e.test.tsx` (extend existing journeys; no new test case)

**Interfaces:**

- Consumes: the plugin `Services` (`FileSystem.FileSystem | Path.Path`) the host already provides (`core/plugin.ts:160-163`).
- Produces: `@internal/plugin-page`'s engine part with no Node import.

- [ ] **Step 1: Pin Review Focus 3 and 4 in the existing journeys.** In the journey that captures a screenshot with an image result, assert the result's data URI equals `data:image/png;base64,` + the base64 of the bytes the browser sent (read back from the saved file under the project root). A frame outside the root is already pinned: `test/it/symbolicate.it.test.ts`'s "a chunk outside the project" case expects no source (`frames` swallows `PATH_OUTSIDE_ROOT` into `null`); it must still pass, now with `NodeFileSystem.layer` and `NodePath.layer` provided to `makeSymbolicator`. Add one case there: an inline `data:` source map (base64) resolves the same source as the file map, which pins the `Base64.decodeString` swap. Run `pnpm vitest run test/e2e/page.e2e.test.tsx test/it/symbolicate.it.test.ts`; all pass before the change (they pin today's behaviour).
- [ ] **Step 2:** Make the edits.
- [ ] **Step 3:** Run `TURBO_CONCURRENCY=70% turbo run typecheck test --filter=@internal/plugin-page`. Expected: pass, the two new assertions included.
- [ ] **Step 4:** Changeset per `check-changesets` (the page plugin ships in `@conciv/app` and the engine defaults). Commit `refactor(plugin-page): the engine part uses FileSystem, Path and ctx.storage, no Node modules`.

### Task 6: `conciv/no-node-import`

**Files:**

- Create: `packages/oxlint-plugin/src/no-node-import.js` (reports an `ImportDeclaration`, `ExportNamedDeclaration`/`ExportAllDeclaration` with a source, or a dynamic `import()` of a literal, whose specifier satisfies `isBuiltin` from `node:module` or is in `['glob']`; message names the specifier and says to use an Effect service from the plugin context)
- Modify: `packages/oxlint-plugin/src/plugin.js` (register it), `packages/oxlint-plugin/src/README.md`
- Modify: `packages/backend-plugin-api/src/README.md` (a plugin's engine part takes `FileSystem`, `Path` and `ChildProcessSpawner` from its context and imports no Node module; `conciv/no-node-import` enforces it)
- Modify: `.oxlintrc.json`: one override turning `conciv/no-node-import` to `error` for the browser-ready plugins by name, today only `packages/plugins/page/src/**` (the playground decides which plugins join; the others stay on Node, maintainer 2026-12-06)

- [ ] **Step 1:** Write the rule; follow the shape of an existing rule in the plugin (e.g. `no-inner-html.js`) and its tests if the plugin has them.
- [ ] **Step 2:** `pnpm lint`. Expected: exit 0 (page is clean after Task 5; the rule covers only page).
- [ ] **Step 3:** Check it bites: add `import {join} from 'node:path'` to `packages/plugins/page/src/page.ts`, run `pnpm lint`, expect one `conciv/no-node-import` error, then revert that line.
- [ ] **Step 4:** Commit `feat(oxlint-plugin): no-node-import, a plugin's code imports no Node module`.

---

## Part 4 (PR 4): the fake engine runs real plugins

### Task 7: one activation, shared by the engine and the fake

**Files:**

- Create: `packages/backend-app-api/src/core/plugin/activate.ts`
- Modify: `packages/backend-app-api/src/core/plugin.ts:160-190` (`load` calls `activate`; `Plugin.layer` stops building `NodeChildProcessSpawner`/`NodeFileSystem`/`NodePath` itself (`plugin.ts:161-163`) and reads `FileSystem`, `Path` and `ChildProcessSpawner` from its context, which the engine's assembly provides)

**Interfaces:**

- Produces:

  `activate(input)` in `activate.ts`, where `input` is `{plugin, list, bundler, scope, platform}`: `plugin` is the loaded plugin (`plugin.id`, `plugin.effect`, as `load` receives it today); `list` and `bundler` are the two arguments `load` passes to `PluginHost.make` today; `scope` is the activation's forked scope; `platform` is the built `Context` of `FileSystem.FileSystem | Path.Path | ChildProcessSpawner`. It returns the effect `load` builds today from `PluginHost.make(...)` through the `updateContext` (keeping `Scope`, the platform, the loggers, the minimum log level and the `Clock`), and requires the host's services (`Effect.Services<ReturnType<typeof PluginHost.make>>`). `grouped`, `inherit`, the span and the exit handling stay in `plugin.ts`. Type names come from `plugin.ts` and `host.ts` as they are.

- [ ] **Step 1:** Extract. Run the browser-bundle check on `packages/backend-app-api/src/core/plugin/activate.ts` (same command, that entry). Expected `0`.
- [ ] **Step 2:** `TURBO_CONCURRENCY=70% turbo run typecheck test --filter=@conciv/backend-app-api --filter=@conciv/backend-defaults`. Expected: pass.
- [ ] **Step 3:** Commit `refactor(backend-app-api): plugin activation is one function the engine and the fake engine share`.

### Task 8: `createFakeEngine({plugins})` runs real engine parts

**Files:**

- Create: `packages/test-utils/src/fakes/fake-file-system.ts` (`memoryFileSystem(): Layer.Layer<FileSystem.FileSystem>` built on `FileSystem.layerNoop` with `makeDirectory`, `writeFile` (honouring `flag: 'wx'`), `readFile`, `readFileString`, `realPath` (normalizes with `Path.layer`'s posix rules; a missing path fails `NotFound`), `exists`, `rename`, `remove` over one `Map<string, Uint8Array>` plus a directory set)
- Create: `packages/test-utils/src/fakes/fake-host.ts` (the host layer: real `Rpc.layer`, `Tool.layer`, `PluginHooks.layer`, `Bus.configured()` on `EventJournalMemory.layerMemory({sessionAlive})` (the fake engine's sessions), `KV.layerMemory`, `Permission.layer` on `PermissionSaved.layerMemory`, `Agent.layer`, `Skill.layer`; `Path.layer`; `memoryFileSystem()`; `Global.Service`/`FSUtil.Service` values over a virtual `/conciv` root; `Identifier.Service` (`Identifier.makeMaker()`) and `InstructionEntry.Service` (an in-memory map), which `PluginHost.make` also yields (`host.ts:80-109`); `Tab` over the fake engine's tabs (`fake-tabs.ts`), with `resolve(sessionId, tabId?)` (added by #1422; the real `Tool.layer` calls it for every `inTab` tool, and page's tools are `inTab`): an unknown or missing tab fails as `backend-defaults/src/core/tab/tab.ts` does, and no `tabId` picks the first of `list`'s order (a visible tab first, then the one focused last); provide it before `Tool.layer`, which requires `Tab.Service` since #1422; `Session`, `App`, `Location`, `Model` services over the fake engine's state; `Image` (`tool.ts:93-97` keeps the original image on any error other than decode or size, so screenshots pass through), `Job` (only page's `queue` action uses it, `connection.ts:426-457`; the playground decides whether it needs `queue`, and if so `job.ts`'s table goes behind a store with a memory layer as `KV` did), `Integration`, `ServersSource`, `BundlerSource`, `EditorSource`, `LogsSource` as values whose every call fails with `test-kit.FAKE_UNSUPPORTED` naming the domain; `ChildProcessSpawner` likewise)
- Modify: `packages/test-utils/src/fakes/fake-types.ts:110` (`plugins?: readonly Plugin<Services>[]`, `Plugin` and `Services` from `@conciv/backend-plugin-api/effect/plugin`, the same type `createBackend`, the engine test kit's `createEngine` and `InstancePlugins.List` take since Part 3: a bare `Plugin` means a plugin that needs only `Scope`, and page needs `FileSystem` and `Path`; the `FakePluginHandler` map type is deleted)
- Modify: `packages/test-utils/src/fakes/fake-plugins.ts` (`invoke` calls the real `Rpc.Service.call(rpcId, method, input)`; plugin rpc events reach the widget through `Bus.listen` forwarded to the fake engine's `publish`)
- Modify: `packages/test-utils/src/fakes/fake-execute.ts:169` (a call whose name is not a scripted `tools` entry runs through `Tool.Service.snapshot()`'s `codeMode.execute(name, input, context)` with a real `Tool.Context` for the session)
- Modify: `packages/test-utils/src/fakes/fake-engine.ts:83-85` (the UiAgent handlers become a `Plugin.define` registering `UiAgent`'s rpc, passed in `plugins` like any other)
- Modify: `packages/test-utils/package.json` (add `@conciv/backend-app-api`, `@conciv/backend-plugin-api`; check no loop: neither depends on test-utils)
- Migrate every caller passing handler maps (find them with `git grep -n "createFakeEngine(" | xargs grep -n "plugins:"`): `packages/plugins/test-runner/test/e2e/tests-panel.e2e.test.tsx`, `packages/frontend-test-utils/src/frontend-test-utils.tsx`, `packages/frontend-defaults/test/**`, `packages/app/test/e2e/mount.e2e.test.ts`, `packages/plugins/tanstack|terminal/test/e2e/*`, `apps/site/playground-shell/play-script.ts`: each handler map becomes a `Plugin.define` that registers the same rpc with the same answers
- Modify: `docs/agents/testing.md`, `packages/skills/skills/conciv-develop/references/rpc-and-testing.md` (the `plugins` option takes engine parts)

**Interfaces:**

- Consumes: Task 4's memory layers, Task 7's `activate`.
- Produces: `createFakeEngine({plugins: readonly Plugin<Services>[]})`.

- Create: `packages/plugins/page/test/e2e/page-fake-engine.e2e.test.tsx`
- Modify: `packages/plugins/page/package.json` (`testBudget` +1, with the account)

- [ ] **Step 1: Write the failing journey.** `describe('the scripted agent works the page through the page plugin on the fake engine')`, one `it`: render a real button "Save draft" in the test page whose click changes its label to "Saved"; `createFakeEngine({plugins: [page]})` (page's default export, `@internal/plugin-page`) with the widget mounted on it; a `FakeLLM` script whose code-mode program calls `page_snapshot`, then `page_click` on "Save draft", then replies "Saved your draft."; assert the panel shows both tool rows done, the button reads "Saved", and the reply is visible.
- [ ] **Step 2:** Run `pnpm vitest run test/e2e/page-fake-engine.e2e.test.tsx` in `packages/plugins/page`. Expected: FAIL (today `plugins` takes handler maps, so the type check or the call fails).
- [ ] **Step 3:** Write `fake-file-system.ts` and `fake-host.ts`; `createFakeEngine` activates each plugin once at creation with Task 7's `activate`, inside the fake engine's own `Scope` (closed when the fake engine is disposed).
- [ ] **Step 4:** Rewire `invoke`, events and tool execution. The fake chat triggers the session hooks the real engine triggers, at the same points (`git grep -n "trigger('session'" packages/backend-defaults/src`: the prompt hooks in `plugin-runtime.ts:399,413`, `experimental.idle` in `engine/app.ts:700`), through the real `PluginHooks.Service`; delete the old per-plugin handler lookup and the rpc parse/encode/declared-error code it needed.
- [ ] **Step 5:** Run the journey again. Expected: PASS.
- [ ] **Step 6:** Migrate every caller. Run `TURBO_CONCURRENCY=70% pnpm test:affected` and `typecheck:affected`. Expected: pass with no test changed except the migrated setup.
- [ ] **Step 7:** Budget account in the commit body: every existing plugin-page journey runs the real engine (`createEngine`); none runs the page plugin's engine part on the fake engine, and none could take it as a step. Commit `feat(test-utils): the fake engine runs plugins' real engine parts on the real host, in memory`.

### Task 9: no plugin exports test utils

**Files:**

- Modify: `packages/plugins/page/package.json` (remove the `./test-utils` export)
- Delete: `packages/plugins/page/src/test-utils.ts`
- Modify: every user of `pageTestPlugin` (`git grep -ln pageTestPlugin`: `packages/plugins/{recorder,tanstack,terminal,whiteboard}/test/e2e/*.e2e.test.tsx`, and page's own `test/e2e/page.e2e.test.tsx` and `test/utils/widget-page.ts`) takes `builtins[0]` from `@internal/plugin-page/builtins` instead
- Modify: `packages/frontend-test-utils/src/frontend-test-utils.tsx:83` (pass `options` when the entry is built in by the same rule `render-test-app.tsx:62` uses, so no caller sets `builtin: true`)
- Move: `packages/plugins/test-runner/src/test-utils.ts` to `packages/plugins/test-runner/test/utils/test-run-state.ts`; remove its `./test-utils` export; update `tests-panel.e2e.test.tsx` and `docs/agents/testing.md`

- [ ] **Step 1:** Switch the four tests to `builtins[0]`, delete page's `test-utils.ts` and export, move test-runner's, fix the kit's options rule.
- [ ] **Step 2:** `TURBO_CONCURRENCY=70% pnpm test:affected`, `typecheck:affected`, `pnpm lint`, `check-changesets`, fallow. Expected: pass, with the same test counts as before this task.
- [ ] **Step 3:** Commit `refactor(plugins): no plugin exports test utils; tests take the real plugin entry`.

---

## After this plan

The playground plan (`aidx-plans`, `docs/superpowers/plans/2026-12-02-site-playgrounds-on-simulation.md`) resumes at its step 2 on top of Part 4.
