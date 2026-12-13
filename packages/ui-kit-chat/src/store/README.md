# ui-kit-chat/src/store

## Overview

Chat state and pure derivations: the `ChatProvider` context with view state, the composer draft, turn coalescing and part grouping, turn rollups, session status, run clock and the tool view context.

## Interface

- `chat-context.tsx`: `ChatProvider` and its hooks (view state, turns, composer).
- `grouping.ts`, `turn-parts.ts`, `turn-rollup.ts`: turn coalescing, part grouping and turn summaries.
- `session-status.ts`, `run-clock.ts`, `active-call.ts`: the session status, the run clock and the active tool call.
- `tool-context.tsx`: the tool view context.

## Invariants

- `chat-context.tsx:useChatContext` throws `useChatContext must be used within a <ChatProvider>`; `ChatProvider` re-mounts its scope when the `chat` object changes (`Show keyed`).
- `chat-context.tsx:ChatScope` groups messages into turns once and keys them by turn key: `useThread().turns` is a list of `TurnItem`s whose array and items keep their identity while a chunk only changes a part, so only the `turn` accessor of the changed turn wakes.
- `chat-context.tsx:ChatScope` owns the composer draft (`draft`, `updateDraft`); given `draft`, `ChatProvider` is controlled and every change leaves through `onDraftChange`, synchronously applied by the parent (a parent that refuses a proposed draft is not supported). `updateDraft` hands the change a shallow copy of the draft (`copyDraft`), sends another copy to `onDraftChange`, never unwraps a value from props, and writes nothing for a draft equal field by field (`sameDraft`), after the scope is disposed, or once the provider's `chat` is no longer the scope's own (`ChatProvider` reads `chat` through one memo, so a `chat={createChat()}` getter keeps one chat).
- `chat-context.tsx:useComposer().send` trims the draft, clears it, then calls `sendMessage`; it does nothing when the trimmed draft is empty.
- `grouping.ts:coalesceTurns` merges consecutive assistant messages into one `Turn`; a message whose metadata parses as `CompactionMetadataSchema` (`@conciv/types/chat-message-types`) opens a new `Turn`, so compaction output never joins the reply before it. An assistant message also opens a new `Turn` when the `run` of its first tool call's outside-call marker (`OutsideCallMetadataSchema`) differs from the message before it, so each outside agent call gets its own turn; messages without a `run` merge as before. `isOutsideTurn(turn)` answers from the same marker; `styled/thread.tsx` uses it to render consecutive outside-call turns as one open list (no fold, no action row, headless `Trace` joined to its neighbours).
- `grouping.ts:diffTurns` (and `coalesceTurns` through it) builds turns from the messages that are not `role: 'activity'` (`foldCodeModeRows`, `@conciv/types/code-mode-rows`): an activity row has no renderer, so it makes no turn, and a reload with or without it keeps every turn and key. A `code-mode.calls` row is folded into its program's `execute_typescript` message as child tool-call parts with `metadata.parentToolCallId`, made by TanStack's `StreamProcessor` from the row's calls, so the trace shows them as before; the row links to the call it names (Claude Code's call id, or the chat() call id), else to the call whose result, parsed with a schema, names its job; a row with no link yet stays its own entry and is drawn as any activity row (not at all), never under a guessed card. Every `sandbox.approval` row (conciv's permission asks, `@conciv/types/permission-rows`) is then folded onto the call it names (`foldPermissionRows`): an answered ask sets that call's `approval` and `metadata.permission.reply`, so its trace row reads `allowed` or `allowed always` (`tool-row.ts`); the row itself makes no turn. The engine drops `sandbox.status`; the opencode adapter can still send a `sandbox.approval` row of its own shape when opencode itself asks, which reads as no ask and stays out of the thread.
- `grouping.ts:diffTurns` reuses a previous turn only when its messages keep the same ids, roles and parts at the same positions, so a prepended page never inherits a newer turn's key.
- `grouping.ts:defaultGrouper` places `text`/`image`/standalone tool calls at the root and `thinking`/`tool-call` in the chain group, and drops blank or model-only parts.
- `session-status.ts:deriveSessionStatus` precedence: stopping, waiting (approval), running, failed, stopped, unstarted, done. `unstarted` is a session with no run recorded (`ran: false`, the panel feeds `runSource() !== null`); it has an empty label, the status bar draws no chip for it and the panel header shows no task segment.
- `run-clock.ts:createRunClock` polls every `RUN_CLOCK_POLL_MS` (1000) only while the run phase is not terminal; a finished run reports a frozen elapsed time.

## Side Effects

- `chat-context.tsx:useComposer` writes the draft through `updateDraft` and calls `chat.sendMessage` / `chat.stop`.
- `run-clock.ts:createRunClock` runs a `createPolled` timer while a run is live.

## Verification

- Run: `pnpm exec turbo run build typecheck --filter=@conciv/ui-kit-chat` from the repo root
