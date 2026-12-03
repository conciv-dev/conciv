# Code mode's child calls belong to their execute_typescript call

Status: design, awaiting maintainer approval. Replaces the `nestedUnderParents` commit on #1336 (f1f2d9bbae).

## The bug is ours

A tool the agent's program calls inside `execute_typescript` (a child call) is code mode's data about that one call.
`@tanstack/ai-code-mode` reports it as custom events (`code_mode:external_call`, `_result`, `_error`) carried with the
parent's `toolCallId`, and its own skill renders them grouped under that call. TanStack has no top-level child tool
call.

conciv turns those events into fake top-level tool calls, and every workaround on this path follows from that:

1. `childCards` / `childCardChunks` (`backend-defaults/src/ai/child-cards.ts`) rewrite our `conciv.code-mode-*`
   events into `TOOL_CALL_START/ARGS/END/RESULT` chunks marked `parentToolCallId`.
2. `chat()` runs `execute_typescript` itself and owns its call and result in `this.messages`. The fake chunks reach
   `@tanstack/ai-sandbox`'s tool-history recorder, which exists for calls a harness runs inside the sandbox; it takes
   them for such calls and appends them to `ctx.messages`. Two writers now hold one turn. When the parent's result
   lands, `chat()` writes its own list back (`activities/chat/index.js:2120-2121`) and the children drop out; the
   recorder's `reconcile` appends them again at the end, after the parent's result. That is the order history shows.
3. The recorder keeps no metadata, so `toolHistory` / `restored` (`chat-server.ts`) put back `parentToolCallId`,
   time, failure and a message id.
4. The order came out wrong, so `nestedUnderParents` sorted it back (#1336).
5. The fake calls must not reach the model, so `withoutHiddenCalls` strips them again.
6. The fakes copy the same shape (`test-utils/src/fakes/fake-execute.ts`, `fake-chat.ts`).

## What TanStack documents (source: `_ref/tanstack-ai`, main f18a309; we run `@tanstack/ai` 1.7.0, which has both APIs)

- **Live: code mode's events under the call.** `docs/code-mode/client-integration.md` ("Showing Code Mode in the UI"):
  catch `code_mode:*` events with `onCustomEvent(eventType, data, {toolCallId})` and keep each one under the
  `execute_typescript` call that sent it; the `execute_typescript` tool-call part renders them. Code mode emits them
  from `emitCustomEvent` in `ai-code-mode/src/bindings/tool-to-binding.ts`.
- **Stored: result metadata.** `docs/tools/tool-result-metadata.md`: a server tool calls
  `context.setResultMetadata(...)`, typed by `resultMetadataSchema`. It is app-only data: "The model never sees it."
  `withPersistence` stores it on the tool message, and a reload fills `part.resultMetadata` again.
- **Not this:** subagents (`docs/chat/subagents.md`, `SubagentPart`, `parentToolCallId` on child runs) are TanStack's
  nested construct for a child _agent run_, not for the calls a program makes.
- Nowhere does TanStack turn a program's calls into top-level tool calls.

## The design (TanStack's documented pattern, nothing else)

A child call is data of its parent call, from the run to the screen and back from history. `chat()` is the only
writer of the turn's messages.

- **Live.** The engine forwards code mode's events as `CUSTOM` chunks carrying the parent's `toolCallId`, as the doc
  shows. No `TOOL_CALL_*` chunk is made for a child.
- **Stored.** conciv's `execute_typescript` declares a `resultMetadataSchema` for its children and, when the program
  settles, calls `context.setResultMetadata({children})`: the calls it ran, in the order they ran
  (`{id, name, args, result | error, outcome?, time}`). `chat()` and `withPersistence` store it on the tool message.
  The stored turn is `call, result`; order is right by construction.
- **Screen.** The chat keeps, per `toolCallId`, the events `onCustomEvent` gives while the call runs, as the doc does;
  once the call has `part.resultMetadata`, that list is the source. `code-run-card` renders each child through the
  tool renderer registry it renders top-level calls with, from one pure function that turns a child entry into the
  part a renderer takes. A reload has only `part.resultMetadata`, so live and history render the same data.
- **Model.** Result metadata never reaches the model, so nothing needs stripping.

## What goes

- `childCards`, `childCardChunks`, `childCallChunks`, `childResultChunks`, `childErrorChunks`, and the
  `ChildMark`/`WireMarks` parsing in `withoutHiddenCalls`.
- In `toolHistory`: everything that exists for child calls (`parentToolCallId` merge, `nestedUnderParents`,
  `readParentToolCallId`). What remains is only what harness-run calls need, if anything; the build lists it.
- `parentToolCallId` grouping in `ui-kit-chat/src/store/grouping.ts` (`ToolCallPartWithParent`, the parent read).
- The fake-chunk shape in `test-utils` fakes; the fakes report children the way the engine now does.

## Open points the build checks first (STOP and report if false)

1. `execute_typescript` in a chat turn is run by `chat()` (the tool bridge), not by the harness: confirm the parent's
   result is written through the `chat()` path above for every harness, and that result metadata is stored and not
   sent to the model.
2. Outside calls (the hub / MCP `execute_typescript` with no chat parent, `run(code, null, ...)` and
   `isOutsideCallMessageId`): the outside call's own `execute_typescript` is the parent card; children ride on its
   result the same way. Confirm how an outside call is stored today and that it fits.
3. `wait_jobs` / the 10 s hand-off: a job settling after the reply. The children must land on the call that settles,
   not the hand-off reply. Confirm where a job's result is written.
4. Denied and cancelled outcomes (`deniedParents`, `RUN_CANCEL_REASON` in `childCards`) move to the parent's result
   as data, not as a rewritten chunk.

## Tests (cheapest level, one per flow)

- backend-defaults it: a program that calls one tool, then hydrate: the stored turn is `call, result` with one child
  in the result's metadata; the same run streamed the child as a custom event under the parent's id. Replaces the
  ordering case from #1336.
- ui-kit-chat unit: the child list renders under its parent live and after the result replaces it, with stable keys.
- The page queued-list journey and the code-run card journeys stay green with no edits beyond the shape.

## Rules

One PR from main. No compatibility path for stored fake child calls (pre-release, no users). No module-level state,
no comments, no `as`, es-toolkit for collection shaping, no new public API beyond the child list on the result.
