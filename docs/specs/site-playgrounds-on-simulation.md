# Site playgrounds on the simulation driver

Status: plan for the maintainer, 2026-11-30. Investigated by reading the code (file:line below). Nothing is built
until it is approved.

## What a playground is

Exactly the composer's drive-mode test (`packages/frontend-defaults/test/e2e/composer.e2e.test.tsx:856-889`), on a
docs page:

- an engine in simulation;
- the real widget with its drive plugin (`conciv.simulation.ui`, `frontend-defaults/src/drive/drive.ts`);
- a script written only with `@conciv/simulation`:
  - `driver` answers the model's turns (`text`, `thinking`, `toolCall`);
  - `frontend` acts as the user (`typeInto`, `clickByRole`).

The script is the only fake part. The widget, its UI and the plugins are real.

## The one hard fact

In that test the engine is a node process started by vitest. A docs visitor has only a browser, and the real engine
does not run in one today. On the `createBackend` path with simulation on:

- it always listens on a port (`backend-defaults/src/engine/start.ts:433`);
- it opens three SQLite databases on `node:sqlite` (`db/connection.ts:2,5`, `home/src/registry/home-db.ts:4`,
  `core/database/layer.ts:4`);
- it starts `worker_threads` pools for session search and code mode (`session-search.ts:329`, `quickjs-thread.ts:67`);
- it writes a state folder, settings, trust files and logs to disk (`start.ts:298`, `settings-storage.ts:4`,
  `engine-login.ts:188`);
- it wraps every turn in a local-process sandbox (`chat-server.ts:595`).

None of these is behind a seam, except the `#fff` file finder, which has a `workerd` variant.

So the engine in the page is one of two things.

## A. The fake engine speaks the simulation protocol (recommended)

- `createFakeEngine` (`@internal/test-utils`) already runs in the browser (`implement(contract)` over an in-memory
  link, `fake-router.ts:45`). The site already runs it.
- Teach it simulation mode, the way the real engine has it:
  - serve the simulation's `backendContract`: each model turn is asked of the driver, and the driver's chunks become
    the fake's replies;
  - serve `uiContract`: `ui.*` calls go to the widget's drive plugin as the `rpc.conciv.simulation.ui.call` event,
    and its `result` is awaited.

  Both contracts are in `packages/protocol/src/simulation.ts`. This is the testkit mirroring the product, as AGENTS.md
  asks.

- `@conciv/simulation`: `driver.ts` and `frontend.ts` take a ready link (a `MessagePort`, via
  `@orpc/client/message-port`) as well as a URL. `frontend.ts` stops importing `ws`. About 6 files, the same change
  the real engine would need anyway.
- Page tools run for real: the fake routes the page plugin's `command`/`result` to the real page plugin's browser
  part (`plugins/page/src/attachment.ts:49`). The demo app is a real app in its own document, because the page
  plugin searches the whole document (`snapshot.ts:145`).
- Missing compared with the real engine: the real permission service (the fake has its own ask cards), real code
  mode (QuickJS), the plugin host and its tools. Demos show only what the fake does like the product.
- Size: `test-utils` (the simulation router), `simulation` (about 6 files), the site (driver scripts, the frame). The
  whole `src/playground` layer is deleted.

## B. The real engine in a Web Worker

- Everything is real.
- It is a port of the engine to the browser, not a transport swap:
  - 6 to 9 packages, about 30 to 45 files;
  - a no-listen start path;
  - wasm SQLite (`drizzle-orm/effect-sqlite-wasm` with the new dependency `@effect/sql-sqlite-wasm`);
  - an in-memory or no-op file system;
  - a Web Worker for search and code mode;
  - stubs for the CLIs, pty and sandbox;
  - a non-node WebSocket upgrade.
- A trial browser bundle of `backend-defaults` is the honest next measurement. This is a product capability (the
  engine in a browser), larger than the site.

## Both need: how the widget reaches an in-page engine

- The widget opens one socket, constructing the browser's own `WebSocket` itself
  (`client/src/connection/engine-connection.ts:177`). Effect's `Socket.WebSocketConstructor` was the seam this spec
  was written against, and it went with the Effect runtime: the connection no longer takes a constructor, and
  `makeBrowserEngineConnection` only normalizes the api base and fills in the timings.
- The engine side already takes any WebSocket-like object (`serve/src/rpc.ts:222`).
- So a `MessageChannel` can stand in for the socket, but the widget has to be told to use it. The options seen:
  - an option on `@conciv/client`'s connection, which is published;
  - the internal shell's bound engine (`frontend-defaults/src/app/browser-engine.ts:31`), which the site can reach
    only by bundling the Solid shell (the deleted shell build).
- `engine`/`history` on the public `ConcivInit` (#1271) is out.

## The widget door (maintainer, 2026-11-30): an opaque internal prop

- The widget and the fake engine run in the same page, so no socket is needed. The widget calls the fake engine's
  in-memory oRPC connection (`engine.connection`) directly, as `renderTestApp({engine: fake})` does.
- The handoff is Backstage's opaque type, which we already have: `createOpaqueType` in
  `@internal/frontend-app-api/opaque` (`packages/frontend-app-api/src/opaque.ts:43`), used today by `OpaqueUi` and
  `OpaqueNoteCard` (`frontend-app-api.ts:94,109`).
- `ConcivInit` gains one field whose public type is opaque, `{$$type: '@conciv/EngineRef'}`, with no readable or
  constructible shape.
- Only our internal code creates one (`createInstance` with the connection inside) and only `@conciv/app`'s mount
  reads it (`toInternal`). Outside users cannot build or open one.
- If a demo still needs a router history, it rides inside the same opaque value, never as its own prop.
- The #1271 `engine`/`history` props are removed.

## Rulings

All settled (maintainer, 2026-11-30): A; the site uses `@internal/test-utils` as it is (private, inlined into the
private site); the opaque internal prop above.

## Then

1. One demo end to end (`getting-started/ask-about-page`), in Chromium and Firefox, shown to the maintainer.
2. Then all demos, with the MDX importing script modules.
3. Then delete `src/playground/**`, the hand-drawn app, `playground-run-view`, `DocsDemo` and the false parts of
   `docs/playground.mdx`.

## Which document the page tools act on (maintainer, 2026-11-30): a `root` selector option on the page plugin

- The page plugin acts on the global `document` today (`plugins/page/src/snapshot.ts:145` `selectDeep`,
  `operations.ts:641`), so on a docs page it would read the docs page.
- The page plugin gets one JSON option, `root: string` (a CSS selector), added to `PageOptionsSchema`
  (`renderer.tsx:37`):
  - Element tools (snapshot, query, text, click, type, grab, capture) search only inside `document.querySelector(root)`
    and its open shadow roots.
  - If the root is a same-origin `<iframe>`, its `contentDocument` is the root, and window tools (console, reload,
    navigate, location, title, network) use the iframe's window.
  - No `root` means the whole `document`, as today.
  - A selector that matches nothing fails the tool with a clear error, never a silent fallback.
  - Every `document` use in the page plugin goes through one root resolver.
- Options reach a built-in through the existing path:
  - config `plugins: [[name, options]]` (`types/src/config-types.ts:118`);
  - the engine's plugin list;
  - `builtinOptions` (`frontend-app-api/src/plugin/bundle-source.ts:352`);
  - `ctx.options`.

  The site's fake engine lists the page plugin with `options: {root: '[data-demo-app]'}`. To prove with a test: that a
  host config naming the built-in page plugin reaches its options and does not load a second copy.
