# solid-diffs/src

## Overview

Solid components that create `@pierre/diffs` `File` / `FileDiff` instances on a `<diffs-container>` element, hydrate them, and re-render them (throttled) when props change, and one that streams code into a `FileStream`. Every instance highlights with the Highlights backend on the page (`preferredHighlighter: 'highlights'`), with no worker. Their Storybook demos live in `@conciv/ui-kit-chat` (`src/tools/styled/solid-code-block.stories.tsx`, `solid-file-diff.stories.tsx`), which renders them with the shipped code theme.

## Interface

- `file-diff.tsx`, `code-block.tsx`, `patch-diff.tsx`: the three components (two files, one file, a patch parsed with `getSingularPatch`), each on `syncRender` (`render-sync.ts`).
- `code-stream.tsx`: `SolidCodeStream` (`file`, `options` (`BaseCodeOptions`), `class`, `plainClass`, `style`), code that grows while it streams, through `FileStream` into a `<div>` it renders.
- `highlighter.ts`: `withHighlights` (sets `preferredHighlighter: 'highlights'` on the options) and `preloadCodeHighlighter` (loads the Highlights backend with one theme, a rejection logged with `log.warn`).
- `scrollable-code.ts`: `withScrollableCode` (adds an `onPostRender` that gives each `code[data-code]` column in the shadow root that scrolls (on an axis whose computed `overflow-x` / `overflow-y` is `auto` or `scroll`, its scroll size exceeds its client size; a clipped column never counts) `tabindex=0`, `role=group` (a named group, never a region landmark) and an `aria-label` naming its lines, removes the three from a column that no longer overflows, then calls the caller's `onPostRender`), so a keyboard can scroll a column that overflows. Overflow is read on each render and again whenever a column or one of its children (the gutter and the line content) resizes, through one `ResizeObserver` per `withScrollableCode` call that each render disconnects and points at the current columns.
- `solid-diffs.tsx`: the entry; also re-exports `createCSSVariablesTheme`, `registerCustomTheme` and a few types from `@pierre/diffs`.
- `jsx.d.ts`: declares the `diffs-container` intrinsic element.

## Invariants

- Payload re-renders are throttled to `RENDER_INTERVAL_MS` = 100 (leading and trailing) through `createThrottledValue` (`render-sync.ts`).
- The first effect run only records options, since `hydrate` does the initial render (`primed`); later runs call `setOptions` and force a render only when the options reference changed.
- Each component builds its options once per `props.options` change (`createMemo(() => withHighlights(withScrollableCode(props.options ?? {})))`) and passes no worker manager to `File` / `FileDiff`.
- Each component calls `instance.cleanUp()` in `onCleanup`.
- `SolidCodeStream` builds its options once, at mount, and owns one `FileStream` and one `ReadableStream` feed at a time: a new `file.contents` that starts with the text already sent enqueues only the rest; any other text closes the feed, cleans the `FileStream` up, replaces it with a new one (a fresh `diffs-container`, `pre` and `code`) and refetches the setup resource from the full text. On unmount it closes the feed, calls `cleanUp()` and drops the instance. The `lang` is `file.lang`, else the one `File` would read from `file.name`. FileStream renders no header.
- `SolidCodeStream` puts `class` / `style` on its wrapper; `FileStream` appends its own `diffs-container` inside it, whose `:host` rule sets 13px / 20px. To match `SolidCodeBlock` (the class on its host), the caller's class makes the wrapper's child inherit its font (ui-kit-chat passes `*:font-inherit-all`).
- Setup runs only through one `createResource`: a fetch waits for the wrapper and the shared highlighter, then takes the current `FileStream` (read after the waits, so a restart whose `refetch` Solid dropped is still picked up) and does nothing if it is gone (unmounted); if that `FileStream` is already set up it returns the kept `setup` promise (`setUp` holds the stream and its promise), otherwise it empties the wrapper and calls `setup`, so each instance and its feed are set up once and every overlapping fetch settles with that setup's outcome. `file.contents` shows as plain text in a `<pre>` (`plainClass`, else `class`) only while the last completed setup failed (`started.error`, kept through a refetch until it completes), not while the first one is pending: a thread turns plain-text fallbacks off and preloads the highlighter.

## Side Effects

- `File` / `FileDiff.hydrate({fileContainer: node})` renders into the `<diffs-container>` element.
- `FileStream.setup(stream, wrapper)` appends its own `diffs-container` into `SolidCodeStream`'s wrapper and pipes the feed through `@pierre/diffs`' stream tokenizer.
- `registerCustomTheme` registers themes in the `@pierre/diffs` global registry when called.
- `preloadCodeHighlighter` starts loading `@pierre/diffs`'s shared Highlights highlighter.

## Verification

- Run: `pnpm exec turbo run build typecheck --filter=@conciv/solid-diffs` from the repo root
