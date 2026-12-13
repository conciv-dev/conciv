# ui-kit-chat/src/tools/styled

## Overview

Themed tool-call cards and building blocks: the generic tool card and fallback, card shell and chrome, meta-tool card, permission card, chips, code and diff blocks, JSON tree and inline rows.

## Interface

- `tool-card.tsx`, `card-shell.tsx`, `card-chrome.tsx`, `card-headline.tsx`: the tool card and its shell; a card renders in full or embedded layout (`useEmbeddedCard`).
- `tool-fallback.tsx`, `generic-tool-headline.ts`, `meta-tool-card.tsx`, `tool-call-card.tsx`, `tool-error-card.tsx`: the cards for a call no tool card draws, a meta tool, and a trace row.
- `chip.tsx`, `code-block.tsx`, `json-tree.tsx`, `shaped-content.tsx`, `error-block.tsx`, `result-image.tsx`, `inline-row.tsx`, `note-row.tsx`, `action-row.tsx`, `collapsible-section.tsx`, `tool-icon.tsx`, `tool-display.tsx`: the pieces cards are built from.
- `code-block.tsx` draws code (`CodeBlockContent`; `CodeBlockStream` for a fence of a reply that can stream: one viewport that holds the streaming view while `streaming` is true and the highlighted code after, same classes and Suspense fallback, and that follows the newest line while it streams) and diffs through `code-diff-view.tsx` (the only product module here that imports `@conciv/solid-diffs` components; `solid-code-block.stories.tsx` and `solid-file-diff.stories.tsx` demo the raw components with `codeTheme()`), loaded with `lazy()` behind a Suspense that shows the plain code until it loads, so a card with a code block does not load the diff renderer with the page. `CodeBlock collapsed` starts closed on the kit's `Collapsible`: the title area (`CodeBlockTitle`) becomes the trigger button, with the trace rows' `FoldIndicator` chevron at its end, the header actions (copy) stay outside it, and the viewport sits in `Collapsible.Content`; `FenceCard` and `CodeFence` pass `collapsed` through.
- `collapsible-card.tsx`: kit-internal.

## Invariants

- `collapsible-card.tsx:CollapsibleCard` is internal to the kit: the `conciv/tool-card-shell` lint rule in `packages/oxlint-plugin` forbids importing it from `@conciv/ui-kit-chat` outside this package; compose `CardShell` or `ToolCard` instead.
- `tool-call-card.tsx:ToolTraceRow` tags a row "from <client>" ("from outside agent" without a client) when its call's metadata carries the hub marker `{conciv: {origin: 'hub', client, run}}` (`OutsideCallMetadataSchema` from `@conciv/types/chat-message-types`); in-page calls carry no tag. Only a row passed `tagged` shows it: `AssistantTurn` (`styled/thread.tsx`) tags the first tool call of an outside turn whose previous turn is not an outside turn from the same client, so a run of calls carries the tag once.

## Side Effects

- `collapsible-card.tsx` applies `useScrollLock` during open/close animations.

## Verification

- Run: `pnpm exec turbo run build typecheck --filter=@conciv/ui-kit-chat` from the repo root
