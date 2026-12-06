# solid-diffs/src

## Overview

Solid components that create `@pierre/diffs` `File` / `FileDiff` instances on a `<diffs-container>` element, hydrate them, and re-render them (throttled) when props change, and one that streams code into a `FileStream`. Every instance highlights with the Highlights backend on the page (`preferredHighlighter: 'highlights'`), with no worker. Storybook demos: `code-block.stories.tsx`, `file-diff.stories.tsx`.

## Interface

- `file-diff.tsx`, `code-block.tsx`, `patch-diff.tsx`: the three components (two files, one file, a patch parsed with `getSingularPatch`), each on `syncRender` (`render-sync.ts`).
- `code-stream.tsx`: `SolidCodeStream` (`file`, `options` (`BaseCodeOptions`), `class`, `style`), code that grows while it streams, through `FileStream` into a `<div>` it renders.
- `highlighter.ts`: `withHighlights` (sets `preferredHighlighter: 'highlights'` on the options) and `preloadCodeHighlighter` (loads the Highlights backend with one theme, a rejection ignored).
- `solid-diffs.tsx`: the entry; also re-exports `createCSSVariablesTheme`, `registerCustomTheme` and a few types from `@pierre/diffs`.
- `jsx.d.ts`: declares the `diffs-container` intrinsic element.

## Invariants

- Payload re-renders are throttled to `RENDER_INTERVAL_MS` = 100 (leading and trailing) through `createThrottledValue` (`render-sync.ts`).
- The first effect run only records options, since `hydrate` does the initial render (`primed`); later runs call `setOptions` and force a render only when the options reference changed.
- Each component builds its options once per `props.options` change (`createMemo(() => withHighlights(props.options))`) and passes no worker manager to `File` / `FileDiff`.
- Each component calls `instance.cleanUp()` in `onCleanup`.
- `SolidCodeStream` owns one `FileStream` and one `ReadableStream` feed per mount: a new `file.contents` that starts with the text already sent enqueues only the rest; any other text closes the feed, cleans the `FileStream` up and sets it up again from the full text (the same `diffs-container` is reused, its `pre` emptied). On unmount it closes the feed and calls `cleanUp()`. The `lang` is `file.lang`, else the one `File` would read from `file.name`. Options are read once, at mount. FileStream renders no header.
- `SolidCodeStream` puts `class` / `style` on its wrapper and makes `FileStream`'s own `diffs-container` inherit the wrapper's `font-size` and `line-height` (its `:host` rule would set 13px / 20px), so the text matches `SolidCodeBlock` given the same class on its host.
- `SolidCodeStream` shows `file.contents` as plain text in a `<pre>` (same `class` / `style`) when `FileStream.setup` rejects (the Highlights backend could not load).

## Side Effects

- `File` / `FileDiff.hydrate({fileContainer: node})` renders into the `<diffs-container>` element.
- `FileStream.setup(stream, wrapper)` appends its own `diffs-container` into `SolidCodeStream`'s wrapper and pipes the feed through `@pierre/diffs`' stream tokenizer.
- `registerCustomTheme` registers themes in the `@pierre/diffs` global registry when called.
- `preloadCodeHighlighter` starts loading `@pierre/diffs`'s shared Highlights highlighter.

## Verification

- Run: `pnpm exec turbo run build typecheck --filter=@conciv/solid-diffs` from the repo root
