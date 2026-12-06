# A plugin's engine part runs on any engine

Status: proposed. Blocks the docs playground rebuild (plan: `aidx-plans`,
`docs/superpowers/plans/2026-12-02-site-playgrounds-on-simulation.md`, step 2).

## Why

The playground runs one real widget on the in-page fake engine (`createFakeEngine`, `@internal/test-utils`), and its
page tools must act on a real demo app through the page plugin's engine part. Today a plugin's engine part runs only
inside the Node engine: it and the plugin host import Node modules, so neither loads in a browser. Two attempts went
wrong:

- #1359 copied page-plugin logic into the shared fake engine (closed: "page plugin logic does not belong in the shared
  fake engine, and the connection mirror must be Effect").
- `feat/page-fake-engine` (unpushed) wrote a second, hand-made plugin host in test-utils (`fake-host.ts`), a copy that
  drifts from the real one. Its own report proposed running the real host instead, with wasm SQLite.

## Rulings (maintainer)

- 2026-12-03: "wouldn't we want the infra to provide such isomorphic fs?"; yes to a lint rule against `node:` imports
  in plugins.
- 2026-12-06: "no sqlite in the browser".
- 2026-12-06: "use everything Effect or the adapter patterns, so instead of using node stuff we use Effect or unjs
  stuff and just provide whichever service depends on the env".

## The rule

Code that runs a plugin depends only on services. Each environment provides the layers:

- a module that defines a service, or uses one, imports no Node module (no `node:*`, `fs`, `path`, `os`, `crypto`,
  `util`, no Node-only package such as `glob`) and calls nothing environment-specific at module top level;
- the Node implementation of a service lives in its own module, named `*-node.ts`, and only the Node engine's assembly
  imports it;
- the browser implementations are in-memory layers over the same service interfaces.

Most services already have this shape (`FSUtil`, `Global`, `KV` are `Context.Service`s with a `layer`). What breaks
the browser today is that the interface and its Node implementation share a module, so loading the interface loads
Node. The work is mostly moving code, not rewriting it.

## Today: what keeps `PluginHost.make` from loading in a browser

Measured with esbuild (`--platform=browser`, entry `packages/backend-app-api/src/core/plugin/host.ts`, 57 source files
in its closure). Every Node import on that path:

| File                       | Import                                                 | Reached from                                                       |
| -------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------ |
| `core/plugin/host.ts:1`    | `node:path` (`path.join` for `storageDirectory`, :106) | entry                                                              |
| `core/bus.ts:12`           | `isDeepStrictEqual` from `node:util` (one use, :298)   | host, rpc, agent, permission, skill, form, credential, integration |
| `util/fs-util.ts:1,6`      | `path`; `glob` through `util/glob.ts`                  | host, skill, effect-flock                                          |
| `util/global.ts:1,3`       | `fs`; `flock.ts` (`crypto`, `os`, `fs`, `fs/promises`) | host, effect-flock                                                 |
| `util/effect-flock.ts:1-3` | `crypto`, `os`, `path`; `hash.ts` (`crypto`)           | `core/credential.ts`                                               |
| `core/skill.ts:2`          | `path`                                                 | host                                                               |

`core/credential.ts` is on the path only because `host.ts:20` imports it for `Credential.Id`, which
`@conciv/protocol/schema/credential` already exports.

The database: `KV.layer` (`core/kv.ts:33`) and `Bus.layer` (`core/bus.ts:179`) read `Database.Service`, a drizzle
SQLite handle. The bus uses it for event sequence numbers and replay on every publish (`bus.ts:202-634`, `:716`,
`:795`), not only when `persist` is on.

Plugins (non-test sources) that import Node: page (`files.ts`, `grabs.ts`, `symbolicate.ts`, `tools.ts`), design
(12 files), ios (3), whiteboard (2), tanstack (1), recorder (1).

## Change

### 1. The host loads anywhere (`@conciv/backend-app-api`)

- `bus.ts`: drop `node:util`; compare with Effect's `Equal`/structural equality or a JSON compare of the two encoded
  events (both are JSON from the same schema).
- `host.ts`: `storageDirectory` from the `Path` service, not `node:path`; `Credential.Id` from
  `@conciv/protocol/schema/credential`, so `credential.ts` and `effect-flock` stay off the path.
- `fs-util.ts`, `global.ts`, `skill.ts`: the service stays where it is; the Node code moves to `fs-util-node.ts`,
  `global-node.ts` (with `flock`), and `skill.ts` takes paths from the `Path` service. The engine's assembly
  (`core/plugin.ts`, which already provides `NodeFileSystem` and `NodePath`) provides the Node layers.
- Proof: the esbuild check above, as a test in `backend-app-api` that bundles `host.ts` for the browser and expects no
  Node import. It fails today.

### 2. Storage behind adapters, no SQLite in the browser

- `KV`: the interface stays; `KV.layer` (drizzle) stays for Node; add `KV.layerMemory`.
- `Bus`: the bus stops reading `Database.Service`. Its database work (latest sequence, reserve a sequence, append
  events, read an aggregate's events, delete an aggregate) becomes an `EventJournal` service with two layers:
  `EventJournal.layerDrizzle` (today's queries, unchanged tables) and `EventJournal.layerMemory`.
- `PermissionSaved` (`core/permission/saved.ts`, saved permission rules): `Permission.layer` needs it and its only
  layer reads `Database.Service`. It gets `PermissionSaved.layerMemory`, same interface (`list`, `add`, `update`,
  `remove`).
- Effect's `KeyValueStore` and unstorage were considered: `KV` already is the adapter, so it gets a memory layer
  instead of a second abstraction.
- These three (`Bus`, `KV`, `PermissionSaved`, plus `credential.ts`, which the fake engine does not model) are every
  `Database.Service` reader in `backend-app-api`.
- Proof: no test runs the bus, `KV` or saved permissions on their own today. New journeys run the same steps on the
  drizzle layer and the memory layer, so the memory layers behave as the drizzle ones.

### 3. Plugins use the services (`@conciv/plugin-page` first)

- `files.ts`: `FileSystem` + `Path` from the plugin's `Services`, `crypto.randomUUID()` (a global), the screenshot
  directory computed inside `save`.
- `grabs.ts`: grabs live in `ctx.storage` (KV), not loose JSON files.
- `symbolicate.ts`: `FileSystem.readFileString`/`realPath`, `Path.resolve`/`fromFileUrl`; Effect's base64 encoding
  for the inline source map, not `Buffer`.
- `tools.ts`: Effect's base64 encoding for the image data URI, not `Buffer`.
- A lint rule, `conciv/no-node-import` (our oxlint plugin), errors on a Node import in a plugin's `src` (tests excluded).
  Not every plugin has to run in a browser (maintainer, 2026-12-06): the playground names the plugins it needs, and
  only those are browser-ready. The rule is on by name for those plugins (page in this change); a plugin the
  playground adds later is moved onto services and added to the list in the same PR. Design, ios, whiteboard,
  tanstack and recorder stay as they are and run only on the Node engine.
  A plugin that runs processes (ios builds, git) uses Effect's `ChildProcessSpawner` service, which the Node engine
  provides and the browser layer fails with a clear error.

### 4. The fake engine runs the real host (`@internal/test-utils`)

- `createFakeEngine({plugins})` takes plugins' real engine parts (`readonly Plugin[]`, the shape of the real engine's
  `start.plugins`; ruled 2026-12-03) and runs each through the real `PluginHost.make`.
- The layers: the real `Rpc`, `Tool`, `PluginHooks`, `Bus` (on `EventJournal.layerMemory`), `KV.layerMemory`,
  `Permission`, `Agent`, `Skill`; `Path.layer`; an in-memory `FileSystem`; the interface-only services (`Tab`,
  `Session`, `App`, `Location`, `Model`) over the fake engine's own state; the ones the fake engine does not model
  (`Image`, `Job`, `Integration`, `Servers`, `Bundler`) fail with `test-kit.FAKE_UNSUPPORTED` naming the domain.
- The fake engine's own rpc copies (parse, encode, declared errors, tool naming) are deleted: the real `Rpc` and `Tool`
  services do that work.
- The fake chat triggers the plugin session hooks the real engine triggers, at the same points
  (`hooks.trigger('session', ...)` in `backend-defaults/src/engine/runtime/plugin-runtime.ts:394,408` and
  `engine/app.ts:700`), through the real `PluginHooks`. A plugin's `prompt` or `experimental.idle` hook (page's
  `addPictures`, for one) runs on the fake engine as on the real one.
- `bus.ts` and `KV` on memory, `FileSystem` in memory: nothing written survives the fake engine; each fake engine
  starts empty.
- test-utils names no plugin and imports none.
- Proof: a page plugin journey on the fake engine: the scripted agent reads and clicks a real element through the page
  plugin (`createFakeEngine({plugins: [page]})`). Every existing plugin-page journey runs the real engine, so none
  covers this; the budget account goes in the commit.

## Testing a plugin with another plugin: no plugin exports test utils

How Backstage does it (checked in `backstage/backstage`, `docs/backend-system/building-plugins-and-modules/02-testing.md`
and `plugins/catalog-node`):

- The core test kit, `@backstage/backend-test-utils`, starts a whole backend: `startTestBackend({features: [myPlugin(),
  ...]})`, with an in-memory mock for every core service (`mockServices.database`, `.logger`, `.rootConfig`, ...). A
  test overrides only what it needs.
- A plugin that needs the catalog depends on the catalog's contract package, `@backstage/plugin-catalog-node` (the
  `catalogServiceRef`), never on the catalog plugin (`plugin-catalog-backend`).
- Its test either adds the real catalog plugin to `features`, or uses the in-memory catalog that the contract package
  exports at `@backstage/plugin-catalog-node/testUtils` (`catalogServiceMock`, an `InMemoryCatalogClient`). The plugin
  package itself exports no test utils.

Ours, the same split without the mocks (AGENTS.md: real implementations, never mocks):

- `createFakeEngine` is our `startTestBackend`: the real host on the memory layers, `plugins` as its `features`.
- A plugin that uses another plugin's contract (for example the page contract, `@conciv/protocol/page`) is tested
  with that plugin's real parts passed in: `createFakeEngine({plugins: [mine, page]})` for the engine, the real
  browser part from the plugin's public entry for the widget. The real page plugin needs no test-only export to be
  used this way; its default export is the plugin.
- No plugin package exports `./test-utils`. Today two do:
  - `@internal/plugin-page/test-utils` (`pageTestPlugin`, the real browser part with `builtin: true`), imported by
    the recorder, tanstack, terminal and whiteboard e2e tests. They import the real entry from `./builtins` instead
    (`builtins[0]`, the same plugin, renderer and tool group); the browser test kit marks an entry it is given as
    built in itself, so no caller adds `builtin: true`. The export is deleted.
  - `@conciv/plugin-test-runner/test-utils` (`createTestRunState`), used only by its own `tests-panel.e2e.test.tsx`. It
    moves under the package's `test/` folder, and the export is deleted.
- If a contract ever needs an in-memory stand-in (Backstage's `catalogServiceMock`), it lives with the contract, not
  in a plugin, and only with a maintainer ruling. None is needed now.

This lands in PR 4, with the fake engine change.

## What is not reused

`feat/page-fake-engine` and `feat/fake-engine-page-tools` are read for their findings, not merged or cherry-picked:
`fake-host.ts` is the copy this spec removes, and the branch carries an unrelated types refactor.

## Written down where agents look

- `docs/agents/packages.md`: the rule above (env-free service modules, `*-node.ts` for Node implementations, memory
  layers for the browser).
- `packages/backend-plugin-api/src/README.md`: a plugin's engine part takes `FileSystem`, `Path` and
  `ChildProcessSpawner` from its context and imports no Node module; `conciv/no-node-import` enforces it.

## Outside this spec

- Which plugins the playground needs beyond page is decided in the playground plan, per demo.
- #1422 (open) changes `packages/plugins/page/src/tools.ts`, which PR 3 also changes; whichever lands second rebases.
- The playground will load the plugin host, Effect and drizzle's table definitions into the docs page. Its bundle cost
  is measured in the playground's step 2, not here.

## PRs, in order

1. The host loads anywhere (section 1).
2. Storage adapters (section 2).
3. Page plugin on services + the lint rule (section 3).
4. The fake engine runs the real host (section 4).
5. Then the playground plan resumes at its step 2 (one demo end to end).

## The `EventJournal` boundary

Every database call in `bus.ts` moves behind it, replay included (`bus.ts:716`, `:795`), so `bus.ts` imports neither
drizzle nor the tables. The journal's operations are exactly the queries `bus.ts` runs today, named for what they do;
no new behaviour.
