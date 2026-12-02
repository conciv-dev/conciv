# Site playgrounds on the product's simulation

Rebuild plan for PR #1291 (`feat/site-playgrounds-on-1271`, draft). The spec stands: `docs/specs/site-playgrounds-on-simulation.md`, with every ruling settled by the maintainer on 2026-11-30:

- approach A (the fake engine speaks the simulation protocol);
- the site uses `@internal/test-utils` as is;
- the widget gets the engine through an opaque internal `EngineRef`;
- the page plugin gets a `root` selector option.

It is on that branch, not on main. **Bring the spec over as is** (`git show origin/feat/site-playgrounds-on-1271:docs/specs/site-playgrounds-on-simulation.md`); do not reuse the branch's code.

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

   The branch's `page-root.ts` (`resolvePageRoot`, `insideRoot`) is the right shape to aim for; rewrite it from the spec, don't copy it. Prove that options reach the built-in through config `plugins: [[name, options]]` with no second copy loaded, as the spec asks. Tests fold into the existing `page.e2e` journeys, under budget; no raise without the per-case account.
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
