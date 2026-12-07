# simulated-playground

## Overview

Playgrounds that run the real widget on the fake engine, in the docs page itself (no iframe, no playground shell
build). Only the model is scripted: each script is a prompt and `FakeLLM` replies (`@internal/test-utils`), and its
page tools run for real on the demo app the stage renders. Today only `getting-started/ask-about-page` plays this way;
every other playground still plays through `src/playground` and the playground shell.

## Invariants

- `simulated-playgrounds.ts`: an id listed here is played by `components/simulated-playground.tsx`
  (`components/playground.tsx` picks it); the rest go to the iframe playground.
- `start-simulated-playground.ts:startSimulatedPlayground`: the fake engine gets the page plugin's real engine part as
  `[page, {root}]`, so the engine lists the `root` option and the widget's built-in page plugin reads it through the
  engine's plugin list (`builtinOptions`), as a config entry `[name, options]` does on the real engine. `root` is the
  `[data-demo-app]` element the stage renders around the demo app.
- The widget is `createConciv` from `@conciv/app` (the built widget) with `engine` set to an `OpaqueEngine` over the
  fake engine's connection, docked (`surface: 'dock'`) in the stage's panel pane.
- Stage size (`components/playground-stage.tsx`, `components/playground-panes.tsx`, shared with the iframe
  playgrounds): nothing is scaled, the widget renders at its real size. The card is as wide as the docs article
  (`w-[100cqw]` against the `@container` on `DocsPage` in `routes/docs/$.tsx`), not the 700px text column. From the
  `@2xl` container width the panes sit side by side: the chat pane is `PANEL.narrowWidth` (400px, from
  `@internal/uno-preset/panel`, the width under which the widget switches to its narrow layout), passed as
  `--chat-pane-width`, and the app pane takes the rest. The stage is as tall as the viewport below fumadocs' sticky
  rows (`--fd-docs-row-3`) and the card header (`--spacing(12)`, the header's `min-h-12`), capped at 38rem
  (`WIDE_STAGE_HEIGHT`, a design choice with no token). Below `@2xl` the panes stack in fixed rows, 18rem for the app
  and 30rem for the chat (`STACKED_ROWS`, also a design choice).
- UI steps (typing the prompt, pressing Enter, starting a new session on Restart) go through `createWidgetDom`
  (`@internal/frontend-defaults/drive/widget-dom`) on the widget's shadow root.
- Pacing: each step waits its `holdMs` (divided by the speed) before its reply plays, the first step starts 200 ms
  after play, text streams at 25 tokens a second times the speed, and Pause holds both. A step's label shows once its
  row (or the reply's first text) is in the thread log, not before. A finished run stays on its final state, with Pause
  disabled (`ended` on the card's sequence), until Restart, which stops any running run, starts a new session in the
  same widget and resets the demo app's counter.
- Restart, at any point and any number of times: the old run's signal aborts every wait it is in, so it pushes no
  reply and releases no gate after that. A queued gate is reused by the next run only while no turn has taken it; a
  gate a stopped turn took stays held, so its turn can never take the new run's replies. Resets run one after another,
  and only the newest Restart plays.
- `simulated-runs.ts`: a failure to start (the fake engine, a plugin's activation, the mount) sets `failure`, which
  shows the playground's error card; unmounting the panel pane disposes the widget and the fake engine.
- Each panel mount owns its playback, its run and its own mount element in the pane; its cleanup aborts the run and
  disposes the playback, and a start whose mount was already cleaned up never mounts. The widget root is read from
  that mount element only, so a remount (StrictMode's double ref attach in dev) can never drive another mount's
  widget.

## Verification

- Run: `pnpm exec turbo run typecheck build --filter=site` from the repo root, then open `/docs/getting-started` and
  `/docs/playground` and watch the demo play to the end.
