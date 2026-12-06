# Site playgrounds on the product's simulation

Rebuild plan for PR #1291 (`feat/site-playgrounds-on-1271`, draft). The spec stands: `docs/specs/site-playgrounds-on-simulation.md`, with every ruling settled by the maintainer on 2026-11-30:

- approach A (the fake engine speaks the simulation protocol);
- the site uses `@internal/test-utils` as is;
- the widget gets the engine through an opaque internal `EngineRef`;
- the page plugin gets a `root` selector option.

It is on that branch, not on main. **Bring the spec over as is** (`git show origin/feat/site-playgrounds-on-1271:docs/specs/site-playgrounds-on-simulation.md`); do not reuse the branch's code.

## Ruling (maintainer, 2026-12-03): in-page calls, no link, no second Vite build. Supersedes approach A and steps 2 to 5 below

The script, the fake engine and the widget run in one page, so no wire protocol sits between them. Read on main:

- The site already plays in-page with no link: `apps/site/playground-shell/` mounts the Solid shell (`ConcivApp`, `@internal/frontend-defaults`) on `createFakeEngine` (`play-script.ts:235`) and acts through the drive plugin over fake engine events (`widget-drive.ts:83`). What is fake is the site's own script format (`src/playground/script.ts`: `Turn`, `Reply`, `UiStep`), the made-up tool results (`ToolReply.result`, `page?: PageEdit`) and the hand-drawn page (`PageState`).
- The second build exists only to compile that Solid shell from source: `vite.playground-shell.config.ts` (`vite-plugin-solid`, its own UnoCSS scan of nine packages), run by `dev` and `build`. The site already mounts the built widget from `@conciv/app` (`mount-live-widget.ts`), into an open shadow root (`mount-impl.tsx:125`).
- `createFakeEngine` is plain TypeScript and oRPC (no Solid). The drive plugin's DOM work is plain DOM: `createWidgetDom(root)` (`frontend-defaults/src/drive/widget-dom.ts:142`, `dom-accessibility-api`). `@conciv/app`'s production build leaves the drive plugin out (`app/src/builtins.ts:21-25`), so the script calls `createWidgetDom` on the widget's shadow root itself.
- `ConcivWidget` in `@conciv/react`, `@conciv/preact` and `@conciv/solid` takes `ConcivInit` as its props and passes a copied `init` to `createConciv` (`react.ts:31-38`, `REFERENCE_FIELDS`).

The plan, one PR each, off main:

1. **`EngineRef`** (`@conciv/app`): `ConcivInit.engine?: {readonly $$type: '@conciv/EngineRef'}`, made with `createOpaqueType` (`@internal/frontend-app-api/opaque`); internal shape `{version: 'v1', connection}`. Only our code creates one; the mount uses the given connection instead of opening a socket. `ConcivWidget` in `@conciv/react`, `@conciv/preact` and `@conciv/solid` carries `engine` (in its `init` and in `REFERENCE_FIELDS`); this reverses the 2026-12-02 "wrappers do not carry it". One type for all: it is declared once in `@conciv/app` (`EngineRef`), and the wrappers get it only through `ConcivInit` (their props already are `ConcivInit`); no wrapper declares its own. Its public type is `{$$type: '@conciv/EngineRef'}` alone; the connection lives only on the internal shape (`createOpaqueType`, `frontend-app-api/src/opaque.ts`), and the mount reads it only through `toInternal`, which refuses any value our code did not make (`OPAQUE_WRONG_TYPE` / `OPAQUE_WRONG_VERSION`). So the public prop gives an outside user nothing to build or read.
2. **One demo end to end**, `getting-started/ask-about-page`: the site renders `<ConcivWidget engine={ref} />` on `createFakeEngine`; the model is scripted with `FakeLLM` (`text`, `toolCall`, `execute`, `thinking`); UI steps call `createWidgetDom` on the widget's shadow root (export `./drive/widget-dom` from `@internal/frontend-defaults`, maintainer yes 2026-12-03); page tools run for real on a real demo app through the page plugin's `root` option (#1332). The playback rules below hold. Screenshots and a screen recording in Chromium and Firefox. **Stop for the maintainer's look.**
3. **Then** every other demo.
4. **Then** delete `apps/site/playground-shell/`, `vite.playground-shell.config.ts` and its `dev`/`build`/`typecheck` steps, `src/playground/**`, the hand-drawn page, `playground-run-view`, `DocsDemo`, and the false parts of `docs/playground.mdx`.

Not used: `@conciv/simulation`'s `driver`/`frontend`, a `MessagePort` link, the fake engine serving the simulation contracts.

## Next PR (2026-12-06): one demo end to end on the real page plugin

Status on main and the engine-anywhere stack:

- Step 1 of the in-page ruling (`EngineRef`) is done: `ConcivInit.engine?: Engine` (`@conciv/protocol/widget`), made with `OpaqueEngine.createInstance` (`@internal/frontend-app-api`), bound by `app/src/mount-impl.tsx:148` with no socket (#1355).
- The page plugin's `root` option is on main (`plugins/page/src/renderer.tsx:38`).
- The fake engine runs plugins' real engine parts in the browser and answers every call through the engine's own handler and error mapping (#1440, stacked on #1437). This PR stacks on #1440.

This PR is step 2: `getting-started/ask-about-page` only. Every other demo stays on today's path until step 3.

- The docs page mounts the built widget (`createConciv` from `@conciv/app`, as `apps/site/src/lib/mount-live-widget.ts` does) with `engine` set to an `OpaqueEngine` over `await createFakeEngine({plugins: [page]})`, where `page` is the page plugin's real engine part. The page plugin's browser part is the widget's own built-in. Its options are `{root}`, a selector for the demo app the stage renders (`src/playground/pages/vite-react/vite-react-page.tsx`, a real React page with source annotations), and they reach the built-in through the engine's plugin list (`builtinOptions`), as the spec says. If the fake engine's plugin list cannot carry options, make it carry them the way the real engine's list does: no site-only path.
- The model is scripted with `FakeLLM` (`text`, `toolCall`, `execute`, `thinking`). The page tools run for real on the demo app. The script asks only for what the real tools return on that page, and its reply text states only what those results say: rewrite the old script's invented results (`page_find` answering `src/App.tsx` line 7) from what the real tools return.
- UI steps (typing the prompt, sending) call `createWidgetDom` on the widget's shadow root. Export `./drive/widget-dom` from `@internal/frontend-defaults` (maintainer yes, 2026-12-03).
- Pacing and the stage's existing look stay. The script is the only fake part.
- Nothing is deleted in this PR except what only this demo used.
- Stop after this PR: screenshots and a short recording in Chromium and Firefox go to the maintainer before step 3.

## Why #1291 is slop

- **It skipped the spec's own gate.** The spec says to build one demo end to end (`getting-started/ask-about-page`), show it to the maintainer in Chromium and Firefox, then the rest, then delete the old playground. #1291 converted every demo at once. Its body still says "in progress: tool rows compared with the real engine, pacing, and the full frame".
- **It is stacked on #1271** (`perf/site-build`, closed), so 122 of its 174 files are #1271's site rework:
  - "every demo is the inline widget", "the playground shell build is gone";
  - the hero layout;
  - removing `@huggingface/transformers`' `onnxruntime-common` package extension and the `onnxruntime-node` build block from `pnpm-workspace.yaml`.

  That has nothing to do with the simulation, and nobody reviewed or ruled on it.

- **It walked public APIs in and out.** It still carries #1271 commits that added public `engine`/`history` options (`createConciv takes engine`, `ConcivWidget takes history`), and later commits that remove them. The opaque `engine` field is threaded through `ConcivWidget` in `@conciv/react`, `@conciv/solid` and `@conciv/preact` (`REFERENCE_FIELDS` + `'engine'`). The spec asks for one opaque field on `ConcivInit`; whether the framework wrappers expose it is a separate question the spec does not settle.
- **The opaque `EngineRef` grew fields with no ruling:** `apiBase` and `drive?: boolean`. The spec rules `connection` (and `history`, only if a demo needs it).
- **Test budget raised** (`plugins/page` 32 to 33) with no account of the new case, as AGENTS.md requires.

## The plan: the spec's increments, one PR each, off main

1. **Page plugin `root` option** (`@conciv/plugin-page`), exactly as the spec describes:
   - `root?: string` in `PageOptionsSchema` (`renderer.tsx`);
   - one resolver that every `document`/`window` use goes through;
   - a same-origin iframe root gives its `contentDocument` and window;
   - no `root` means the page, as today;
   - a selector that matches nothing fails the tool with a clear error.

   The branch's `page-root.ts` (`resolvePageRoot`, `insideRoot`) is the right shape to aim for; rewrite it from the spec, don't copy it. Prove that options reach the built-in through config `plugins: [[name, options]]` with no second copy loaded, as the spec asks.

   **First attempt, #1325 (`feat/page-root-option`), closed as slop (maintainer, 2026-12-02).** The idea was right (one resolver, element checks that work on elements from another frame); the build was not:
   - a `WeakMap` cache of parsed options in `renderer.tsx`, where main parsed `ctx.options` on each call;
   - frame console capture by hand: two `WeakMap`s (`buffers`, `framePages`), a hand-made `Scope` per frame, and a `dispose` that re-resolved the root to find what to close;
   - `type Rooted = {root} | {error}`, a homemade Either;
   - `Effect.runSync(Effect.try(...))` as try/catch, and a `caught` identity function;
   - in `highlight.tsx`, a `{doc, AbortController}` pair re-binding a scroll listener by hand, and a `pointer.stale` flag;
   - work nobody asked for: a 400 ms frame-load wait, following the frame console across reloads with a capture-phase `load` listener, and two inspector perf commits;
   - tests: the element root was folded into the unrelated "element named after a built-in" test, and the frame root into one run-on journey of nine flows, to avoid a budget raise.

   **The rebuild, off main, one PR:**
   - `root` in `PageOptionsSchema`, parsed with `PageOptionsSchema.parse(ctx.options)` where it is read, as main does. No cache.
   - One resolver, an Effect that fails with the catalog errors `ROOT_NOT_FOUND` and `ROOT_FRAME_UNREADABLE` (no throw-then-wrap, no `runSync` as try/catch). A root that is not there, or a frame not loaded, fails the tool: no wait.
   - Element checks that work across frames (`isHtml` by namespace, `isInput`/`isField`/`isImage` by local name, `isElement`/`isShadowRoot` by node type), one copy each.
   - A frame root's console is captured through Effect's `ScopedRef` (one resource, swapped when the frame's window changes, closed with its owner). Nothing follows reloads unless that falls out of the `ScopedRef` for free.
   - The highlight inspector reads the root's document through an accessor; its listeners use `@solid-primitives/event-listener` with that accessor as the target. No hand re-binding, no perf rework.
   - Tests: one journey per flow (element root; frame root; a root that matches nothing), each new case listed with the existing test checked and why it does not cover it, then the budget raised with that account.

2. **`@conciv/simulation` takes a ready link:**
   - `driver.ts` and `frontend.ts` accept an oRPC `MessagePort` link (`@orpc/client/message-port`) as well as a URL;
   - `frontend.ts` stops importing `ws`;
   - an `./in-page` export only if a browser caller needs one.

   About 6 files, as the spec estimates. Check that the `@conciv/backend-app-api` dependency drop is right, separately.

3. **The fake engine in simulation mode** (`@internal/test-utils`):
   - it serves `backendContract` (model turns asked of the driver) and `uiContract` (forwarded to the widget's drive plugin as the `conciv.simulation.ui` `call` event, then `result` awaited), on the contracts in `packages/protocol/src/simulation.ts`;
   - page tools are routed to the real page plugin's browser part;
   - this mirrors the real engine, per the testkit rule.
4. **The `EngineRef`** (`@conciv/app`):
   - `ConcivInit.engine?: {readonly $$type: '@conciv/EngineRef'}`, made with `createOpaqueType` (`@internal/frontend-app-api/opaque`);
   - the internal shape is `{version: 'v1', connection}`, plus `history` only if step 5 proves a demo needs it;
   - only `@conciv/app`'s mount reads it.

   It is internal (maintainer, 2026-12-02): nobody outside conciv's own code can create or read one, and the framework wrappers (`ConcivWidget` in `@conciv/react`, `@conciv/solid`, `@conciv/preact`) do **not** carry it. The site calls `createConciv` directly.

5. **One demo end to end:** `getting-started/ask-about-page` on the simulation, with a script written only with `@conciv/simulation` (`driver` + `frontend`), in the existing site playground frame. Screenshots and a short screen recording in Chromium and Firefox go to the user. **Stop here for the user's look.**
6. **Then** every other demo, each a script module the MDX imports.
7. **Then** delete `src/playground/**`, the hand-drawn app, `playground-run-view`, `DocsDemo`, and the false parts of `docs/playground.mdx`.

Anything from #1271 (the inline-widget hero, the shell build removal, the transformers/onnx dependency removal) is its own decision for the user, not part of this lane.

## Root cause of today's playground playback (RCA 2026-12-02, evidence in `2026-12-02-playground-rca-evidence.md`)

Fixed in this rewrite, not patched before it (maintainer, 2026-12-02).

- **The reader watches the wrong widget.** Each iframe runs two `ConcivApp`s: the playing one and a "spare" booted for the next loop (`apps/site/src/playground/frame-widgets.ts`). The spare is hidden with `visibility: hidden` on its host, but the open panel has the class `visible` (`frame-defaults/src/shell/panel-placement.ts:11`, needed for its pop-in). A descendant's `visible` overrides the ancestor's `hidden`, so the spare's empty panel paints over the run. That hides loop 1 and the whole hold. It came in with #1258.
- **4.5 s to start.** The iframe boots only after in-view: hydration and the 600 ms dwell, the iframe document, about 45 shell chunks, the lazy drive chunk, the animation settle, then a full `pace.beat` of 1100 ms before the first prompt. Two demos and the outer docs widget boot at the same moment.
- **Hold and loop.** A 3800 ms `TAIL_HOLD` timer, then a reset by swapping to the spare widget.

### Required in the rewrite (option B, ruled)

- **One widget per playground.** No spare and no second `ConcivApp`. At the end of a run, the final state (the answer in the panel and the changed app) stays on screen for the hold. Then the reset happens in place: the demo app is reset (`resetPage`) and the panel starts a new session in the same widget, then the script plays again. This is evlog's model (`_ref/evlog/apps/docs/app/composables/useTimedSequence.ts`: one clock, hold = the tail after the last event, reset state in place, nothing remounted).
- **The first visible step comes about 200 ms after playing starts**, as evlog does, not after a full beat.
- **Boot before the reader arrives.** Use a wider in-view margin or an idle mount for the first demo, so that coming into view only starts a frame that is already ready. Load the drive plugin eagerly, not as a lazy entry.
- **Drop the outer "Starting the panel…" placeholder** once the frame is ready.
- **A site e2e guard:** after playing starts plus one beat, the scripted prompt can be seen in the panel (`getByRole` / text). Nothing checks that today.

## Playback requirements (maintainer, 2026-12-02, seen on today's site)

The playground today plays badly:

- **Slow to start.** Coming into view (or pressing play), nothing happens for about 4.5 s. Play must start the scenario at once, with visible feedback in the same frame (the status changes and the first step begins). If something has to load first, show that it is loading.
- **It loops on its own.** At the end it jumps back to the start, sits for a few seconds, then loops again. A finished run stays on its final state, showing what happened, until the reader presses Replay. No auto-restart, and no idle wait before a loop.
- **It is too fast to follow.** Each step must be readable: text streams at a reading pace, and the app and panel changes hold long enough to see. Pacing comes from the script (per-step durations) at the default 1x, and the speed control only goes faster from there. Check it by watching a full run at 1x: a first-time reader must be able to say what happened at each step.

Each of these is checked in the step 5 demo and shown to the maintainer as a screen recording, not only screenshots.

## Done (per PR)

- Changesets for published packages (`@conciv/plugin-page`, `@conciv/simulation`, `@conciv/app`); site-only PRs get `no-changeset`.
- Fallow audit is clean.
- Every UI step shown to the user with screenshots before its PR.
