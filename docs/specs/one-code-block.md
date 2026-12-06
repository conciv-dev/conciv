# One code block: @pierre/diffs with the Highlights backend, everywhere

Status: plan, 2026-12-06. Replaces the engine-served highlight workers that were built on `fix/hub-e2e-findings` and
taken out of PR #1441 (kept on the local branch `archive/highlight-served-workers`).

## Problem

conciv shows code in many places, and almost all of it already goes through one component: `CodeBlockContent` /
`DiffBlock` in `packages/ui-kit-chat/src/tools/styled/code-block.tsx`, which render `@pierre/diffs` `File` and
`FileDiff` through `@conciv/solid-diffs` (`SolidCodeBlock`, `SolidFileDiff`, `SolidPatchDiff`). The tool cards (bash,
search, file read, apply patch, code run, ui, meta tool), the page plugin, plugin UIs and a complete markdown code block
all use it.

The exceptions, all in `packages/ui-kit-chat/src/styled/markdown-renderer.tsx`:

- **A streaming markdown code block** (`StreamedCodeBody`, `StreamedCodeRows`) is coloured by conciv's own Shiki
  highlighter: the module-level backend in `markdown-renderer.tsx` (`createBoundedCache`, `createWorkerBackend`,
  `ensureBackend`, `warmHighlighter`), `highlight-worker.ts` and `highlight-shared.ts`, loaded as a 1.5 MB
  `?worker&inline` worker that loads all 16 grammars when it starts (10.7 MB transferred in dev).
- **Compact markdown** (`MarkdownRenderer` with `compact`, used by the session picker's search snippets in
  `frontend-defaults/src/composer/session-selector.tsx`) passes no `highlightCode`, so a code block there is a bare
  `<pre>`.
- **A mermaid code block** that is loading or fails to draw (`MermaidDiagram`) shows a bare `<pre>`.
- `shiki/langs` is imported for `bundledLanguages` (`highlightableLanguage`) and `bundledLanguagesInfo`
  (`languageName`).

`@pierre/diffs` runs with its default backend, Shiki JS, through a worker pool (`solid-diffs/src/worker-pool.ts`)
started from the 1.27 MB inline portable worker. Its docs say the Highlights backend "usually performs best without a
worker pool", and that a pool made highlighted output appear 1.5 to 4 times later. Highlights holds all 190 language
lexers in one WebAssembly module (282 KB, 123 KB gzipped) with no grammar downloads, runs synchronously, and streams.

## Goal

Every code block and diff in conciv, streaming or not, in a complete message or not, renders through the one code block
component, on `@pierre/diffs` with the Highlights backend, on the page, with no worker.

## Design

### The backend

`@conciv/solid-diffs` sets `preferredHighlighter: 'highlights'` in one place, for every component it wraps, so no caller
names a backend. The conciv code theme (`ui-kit-chat/src/theme/code-theme-tokens.ts`, today a Shiki
`createCssVariablesTheme`) becomes `@pierre/diffs`' `createCSSVariablesTheme` with the same variable names and
defaults, registered with the `'diffs'` theme type, which works with every backend. Colours on screen do not change.

### Streaming

A streaming markdown code block renders the same code block component as a complete one, with its content streamed
through `@pierre/diffs`' `FileStream` (which accepts `preferredHighlighter`). `@conciv/solid-diffs` gets a Solid wrapper
for it beside `SolidCodeBlock`. The markdown hands the block its whole text on every update; the wrapper owns one stream
per block and enqueues only what was appended. If the new text does not start with what was already sent, it cleans the
`FileStream` up and starts again from the full text; on unmount it calls `cleanUp()`. When the reply completes, the block
becomes `File` with the same options, so nothing visibly changes. If `FileStream` turns out unable to match `File`'s
output, the fallback is `File` re-rendered on each update through `SolidCodeBlock`'s existing throttled `syncRender`;
report which was chosen and why.

### Compact markdown and mermaid

Compact markdown renders a code block with the code block component's content (`CodeBlockContent`) and no header or Copy button, because the snippet sits inside a combobox option, which may not hold a button.
`MermaidDiagram` shows `FenceCard` for the code while the diagram loads or when it fails to draw, instead of a bare
`<pre>`.

### Language names

`shiki/langs` goes. Neither `@pierre/diffs` nor `@pierre/highlights` has display names for languages, so the header label is the
fence's language as written, lowercased (`ts`, `python`), and `text` when there is none. There is no known-language check: Highlights
renders an unknown language as plain text by itself.

### What is deleted

- `ui-kit-chat`: `highlight-worker.ts`, `highlight-shared.ts`, the highlighter backend and its module-level caches and
  signal in `markdown-renderer.tsx`, `warmHighlighter` and its callers (`markdown.tsx`, `thread.tsx`),
  `StreamedCodeBody`, `StreamedCodeRows` and their token helpers, and the `shiki` and `@shikijs/langs-precompiled`
  dependencies.
- `solid-diffs`: `worker-pool.ts` and `withHighlightWorkerPool`; `SolidCodeBlock`, `SolidFileDiff` and
  `SolidPatchDiff` construct `File` / `FileDiff` with no pool.
- `unplugin/src/core/vite.ts` and `apps/storybook/src/storybook/main.ts`: the Shiki entries in their dependency lists;
  `apps/storybook`'s `shiki` and `@shikijs/langs-precompiled` dependencies if nothing else uses them.
- Tests and stories that only exercise the deleted pieces.

`apps/site` and `apps/site-snippets` (the React marketing site, Shiki with magic-move) are out of scope.

## Proof

In a real browser on the tanstack-start example and the root e2e `nextjs` app:

- a reply with a TypeScript and a Python block is coloured while streaming and has the same colours when complete
  (screenshots during and after);
- a diff card and a tool card with code are coloured;
- a session picker search snippet with a code block shows the code block component;
- no worker is created;
- bytes transferred for that reply, before and after.

## Tests

Per `docs/agents/testing.md`, extend the journeys that already render highlighted code; the budget must not grow:

- the ui-kit-chat markdown journey shows a streamed block coloured before the stream ends and the same block after;
- the session picker journey that shows a search snippet asserts the code block component in it.

Each new assertion fails without the change. No test-only option, export or branch.
