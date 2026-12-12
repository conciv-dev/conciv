# solid/src

## Overview

Exports the `ConcivWidget` Solid component (`solid.ts`). It creates a detached div, mounts the widget into it with `createConciv(el, init)` from `@conciv/app`, and remounts whenever any `ConcivInit` field (id, apiBase, settings, plugins, grabProvider, engineToken, engine) changes. It re-exports the `ConcivInit` and `ConcivSettingsInit` types.

## Invariants

- `ConcivWidget` (`solid.ts`): returns null when solid-js/web `isServer` is true
- `ConcivWidget` (`solid.ts`): the createEffect builds the init from every `ConcivInit` prop and tracks each; a change unmounts the previous handle before `createConciv` runs again

## Side Effects

- `ConcivWidget` (`solid.ts`): document.createElement('div') plus createConciv(el, init), which mounts the widget into the DOM at once
- `ConcivWidget` (`solid.ts`): onCleanup calls handle.unmount()

## Verification

- Run: `pnpm exec turbo run typecheck --filter=@conciv/solid` from the repo root (the package has no tests yet)
