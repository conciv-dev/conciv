# solid-diffs/src

## Overview

Solid components that create `@pierre/diffs` `File` / `FileDiff` instances on a `<diffs-container>` element, hydrate them, and re-render them (throttled) when props change. Every instance highlights with the Highlights backend on the page (`preferredHighlighter: 'highlights'`), with no worker. Storybook demos: `code-block.stories.tsx`, `file-diff.stories.tsx`.

## Interface

- `file-diff.tsx`, `code-block.tsx`, `patch-diff.tsx`: the three components (two files, one file, a patch parsed with `getSingularPatch`), each on `syncRender` (`render-sync.ts`).
- `highlighter.ts`: `withHighlights` (sets `preferredHighlighter: 'highlights'` on the options) and `preloadCodeHighlighter` (loads the Highlights backend with one theme, a rejection ignored).
- `solid-diffs.tsx`: the entry; also re-exports `createCSSVariablesTheme`, `registerCustomTheme` and a few types from `@pierre/diffs`.
- `jsx.d.ts`: declares the `diffs-container` intrinsic element.

## Invariants

- Payload re-renders are throttled to `RENDER_INTERVAL_MS` = 100 (leading and trailing) through `createThrottledValue` (`render-sync.ts`).
- The first effect run only records options, since `hydrate` does the initial render (`primed`); later runs call `setOptions` and force a render only when the options reference changed.
- Each component builds its options once per `props.options` change (`createMemo(() => withHighlights(props.options))`) and passes no worker manager to `File` / `FileDiff`.
- Each component calls `instance.cleanUp()` in `onCleanup`.

## Side Effects

- `File` / `FileDiff.hydrate({fileContainer: node})` renders into the `<diffs-container>` element.
- `registerCustomTheme` registers themes in the `@pierre/diffs` global registry when called.
- `preloadCodeHighlighter` starts loading `@pierre/diffs`'s shared Highlights highlighter.

## Verification

- Run: `pnpm exec turbo run build typecheck --filter=@conciv/solid-diffs` from the repo root
