# preact/src

## Overview

Single entry `preact.ts`: a Preact component that renders an anchor `<div>` and mounts the widget on it with `createConciv(host, init)` from `@conciv/app`, unmounting on cleanup. It re-exports the `ConcivInit` and `ConcivSettingsInit` types.

## Invariants

- Mounting waits until the ref host exists (`if (!host) return`).
- `id`, `apiBase` and `settings` are compared by `JSON.stringify({id, apiBase, settings})` (`configKey`); `plugins`, `grabProvider`, `engineToken` and `engine` are compared by reference; the stored `config` changes only when the key or one of those references changes.
- The effect cleanup calls `unmount()` on what `createConciv` returned, before a remount and on unmount.

## Side Effects

- `createConciv(host, init)` mounts the widget into the rendered div at once (`preact.ts`); a failed mount throws from the effect.

## Verification

- Run: `pnpm exec turbo run typecheck --filter=@conciv/preact` from the repo root (the package has no tests yet)
