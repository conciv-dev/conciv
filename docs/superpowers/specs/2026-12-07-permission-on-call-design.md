# Every permission ask is one TanStack approval row on its call

Date: 2026-12-07. PR: #1447. Replaces the approach of commits dcfeada314 and 2f274f45a2.

## Intent

When the user answers a permission ask, the call that asked shows the answer: `allowed` or `allowed always`
(`denied` already shows). This holds for every ask:

- the CLI's own actions (Claude Code's Bash `rm -r`, `sudo`, risky git; an ACP agent's tools);
- a conciv tool that asks through `context.permission.assert` (a program's child call, a direct widget call);
- an outside agent (hub).

The answer survives a reload and shows in every window. There is one way to do it: one record (TanStack's
`sandbox.approval` row), one answer path (live). The ask code conciv wrote around TanStack is deleted wherever
TanStack AI or its CLI adapters provide the piece.

## Goals, non-goals

- Goal: one record for every ask, TanStack's `sandbox.approval` activity row.
- Goal: the ask is answered live: the waiting command or call runs on the click. Nothing runs twice.
- Non-goal: `@tanstack/ai-harness`. It is for building your own agent on an API model; it runs Claude Code and Codex
  only as sub-agents (`codingAgents`, `docs/harness/coding-agents.md`). conciv drives the user's CLI itself.
- Non-goal: TanStack's deny-and-re-run flow (`respondToSandboxApproval`). See "Why live".
- Non-goal: switching the Gemini harness to `agy` (`agy acp`). Separate PR.
- Non-goal: asks for OpenCode and Codex. conciv's OpenCode harness never asks today (`permissionGate: 'none'`,
  `harness/src/opencode/opencode.ts`), and `codex exec` cannot ask at all (`ai-codex/src/adapters/policy-map.ts:1-20`).
  conciv tools they call still ask through `permission.assert`.
- Anti-goal: a second record or a second answer path for some kind of ask.

## What TanStack provides, and where it stops (read, file:line in `_ref/tanstack-ai`)

- **Record.** The `sandbox.approval` activity row: `{approvalId, title, status: pending | granted | denied, detail}`,
  id `sandbox.approval:<approvalId>`, built with `sandboxApprovalActivity` (`ai/src/activity-types.ts:190-217`,
  exported from `@tanstack/ai`). Saved by the activities store and restored on reload (`docs/sandbox/events.md`).
- **Live hooks.** The Claude bridge's `permission.resolve` may return a Promise (`ai-sandbox/src/tool-bridge.ts:57-63`).
  ACP's `onPermissionRequest` may return a Promise and overrides the default (`ai-acp/src/types/acp-types.ts:86`).
- **Policy.** `defineSandboxPolicy` has `allow | ask | deny` only, mapped onto Claude modes `bypassPermissions |
  acceptEdits | default` (`ai-claude-code/src/adapters/policy-map.ts`). It has no `auto`, and it does not turn
  `commands.ask` globs into Claude ask rules: it checks them only when Claude calls the prompt tool.
- **Where it stops:**
  - Tool approvals under a CLI adapter throw: `Tool "…" has needsApproval, which harness adapters do not support`
    (`ai-sandbox/src/tool-bridge.ts:153-166`); in code mode: `Code Mode cannot expose tools that require approval`
    (`ai-code-mode/src/create-code-mode-tool.ts:112-129`). Inner code-mode tools get no `emitActivity`. So a conciv
    tool's ask is conciv's: `context.permission.assert`.
  - `respondToSandboxApproval` marks the row and starts a new run (`ai-client chat-client.ts:3825`). There is no
    TanStack call that answers a waiting call.
  - `chat()` reads saved decided `sandbox.approval` rows into `approvals` (`ai/src/activities/chat/index.ts:2244`);
    `withApprovalContinuation` adds "The user answered your approval requests. Continue the task." only to a run whose
    last message is not the user's. conciv's runs end with a user message (`core/session/inbox.ts:151`), and conciv
    replaces the adapters' resolvers that read `approvals`. A test pins that no model request carries the text.

## Why live, not deny-and-re-run (measured, `scratchpad/spike-rerun`)

With TanStack's flow, the real Claude CLI ended its turn on the denial; after Allow a new run started with the
continuation text, and Claude retyped the command (4 of 4). Each ask cost one more Claude run (about 5 s,
$0.02–0.08), the first call row reads `denied`, and the answer is yes/no for the thread only. For a code-mode program,
Claude sent the whole program again after Allow (3 of 3): the call before the ask ran twice, and Claude reported
success without saying so. TanStack avoids that only with `ai-harness`'s step log, which conciv does not use.

## Decisions

1. **One record.** Every ask is a `sandbox.approval` row:
   - id `sandbox.approval:<requestId>` (`requestId` is `per_…`, never an adapter's `provider:` id);
   - content `{approvalId: requestId, title, status, detail: {toolCallId?, input, always: boolean, reply?: 'once' |
     'always', ended?: 'cancelled'}}`;
   - `title` is today's card title (`formatCardTitle`, `permission-cards.ts`); `toolCallId` is the request's
     `source.id`; `always` is whether the ask offers "Allow always" (`save` not empty);
   - a cancelled ask is `denied` with `ended: 'cancelled'`.
2. **One machine** (house rule, `docs/superpowers/specs/2026-08-01-state-machine-rewrites.md`).
   `@conciv/types/permission-rows`: a pure `transitionPermission(state, event) -> {state, rows}` over `asked`,
   `replied` and `cancelled`, plus the readers `pendingAsks(messages)` and `foldPermissionRows(messages)`. It lives in
   `types` so the engine and the fake engine (`test-utils/src/fakes/fake-chat.ts`, which `pane.e2e` runs on) share it.
   The engine's runner owns the state, turns `Permission` bus events into machine events, and shows and stores each
   row.
3. **A dying ask says so.** `Permission` publishes `permission.cancelled` when a pending ask ends unanswered: its
   assert is interrupted, or the service closes.
4. **A row left pending by a dead server is cancelled.** On hydrate, a stored pending row whose request is not open
   in `Permission` is stored as cancelled. The same happens when an answer finds the request gone.
5. **Who decides, unchanged:**
   - Claude: its `auto` mode plus `CLAUDE_ASK_RULES` as Claude's own ask rules (TanStack's policy has no `auto`, and
     only Claude can decide what reaches conciv in that mode); what reaches conciv is asked
     (`defineSandboxPolicy({default: 'ask'})`, `chat-server.ts:620`).
   - ACP agents: what the agent asks.
   - conciv tools and outside agents: `Permission`'s rules and saved "always" answers.
6. **One answer path, live.** Every ask goes to `Permission.assert`, which waits; the click goes through
   `permissionDecision`. A CLI ask carries the CLI's tool call id as its `source.id`: Claude sends `tool_use_id` to its
   prompt tool, the id of its tool-call part (`ai-claude-code/src/stream/translate.ts:307`); ACP gives
   `toolCall.toolCallId` (`ai-acp/src/stream/translate.ts:247`).
7. **The call shows the answer in TanStack's field.** `foldPermissionRows` sets `ToolCallPart.approval {id,
   needsApproval: true, approved}` and `metadata.permission.reply` on the part whose id is `detail.toolCallId`,
   after `foldCodeModeRows`. The strip and the attention labels read `pendingAsks(messages)`, which keeps today's
   `ApprovalAsk` shape.
8. **Claude's ask must not time out.** Measured (`scratchpad/spike-wait`, Claude Code 2.1.337): Claude aborts a
   permission prompt with no reply for 300 s (`MCP server "tanstack" tool "approval_prompt" sent no response or
   progress for 300s; aborting.`) and the command does not run. `MCP_TOOL_TIMEOUT` (`harness/src/claude/chat.ts:55,123`)
   does not raise it. A bug today. Fix: `CLAUDE_CODE_MCP_TOOL_IDLE_TIMEOUT: '0'` in the same env; with it the spike
   answered after 11 and 31 minutes and the command ran. `agy acp` waited 11 minutes and ran the command with no
   setting. OpenCode 2.4.5 could not be tested: `@tanstack/ai-opencode` 1.1.0 waits for `opencode server listening`
   (`process/sandbox-server.ts:9`) and the v1 API, and 2.4.5 prints `server listening on …` and serves a v2 API, so
   conciv's OpenCode harness cannot start it today. Separate issue.

## Exactly what changes (read on `feat/allowed-call-mark` at 2f274f45a2 and `main` at dc2aa082c1)

The branch is rebuilt from `main`. 2f274f45a2's "a tool asks through its call" (`Tool.Context.permission.assert`,
`Permission.forCall`, every plugin ask moved to its call) is kept: it links an ask to its call. Its `Ref<Grant>`
part and all of dcfeada314 are dropped.

**Deleted:**

- Card events: `approvalRequestedEvent`, `approvalSettledEvent`, `readApprovalAsk`, `readApprovalSettled`
  (`types/src/chat-event-types.ts:72-107`); the client's `notice` for them (`client/src/chat/chat-connection.ts:316-328`);
  `buildAsk`, the `arrived` fold and `served.pending` (`client/src/chat/session.ts:87,271,482`).
- Hydrate's asks: `ChatPendingApprovalSchema` and `pendingApprovals` (`protocol/src/contract.ts:161-184`);
  `pendingPermissions` / `pendingCards` and the `catchUp` replay of asks as events
  (`backend-defaults/src/backend-defaults.ts:67,141,198,331-334`).
- Card upkeep in `backend-defaults/src/engine/runtime/permission-cards.ts`: `buildCard`, `showCard`, `dropCard`,
  `followPermissionCards`, `pendingPermissionCards`, `settlingAsks`; their callers `engine/app.ts:861,960,1001` and
  `engine/api/rpc/router.ts:229`.
- Fake engine: its own pending list and `approvalSettledEvent` (`test-utils/src/fakes/fake-chat.ts:343,676`).

**Changed:**

- `tool-bridge-server.ts` `readPromptAsk`: reads `tool_use_id` into the ask.
- `gemini-cli.ts` `askPermission`: passes `toolCall.toolCallId`.
- `HarnessPermissionAsk` (`types/src/harness-types.ts`): gains `toolCallId?`. `askForHarness` puts it in `source`.
- `decidePermissionCard`: `'gone'` cancels the row instead of `dropCard`.
- The client's `pendingApprovals` reads `pendingAsks(messages)`; its readers (`chat-pane.tsx:534`,
  `live-sessions.ts:49,214`, `pane-status.ts:16`, `attention-sources.ts:29-39`, `permission-strip.tsx`) keep their
  code. Tests that read `hydrate().pendingApprovals` read `pendingAsks(hydrate().messages)`: `hub.it.test.ts:75,158,
  162,269`, `router.it.test.ts:289`, `frontend-defaults/test/utils/engine-client.ts:26`,
  `engine-kit/src/harness-engine.ts:295`, `client/test/e2e/session.e2e.test.ts`.
- `ui-kit-chat/src/tools/primitives/tool-row.ts`: the `allowed` / `allowed always` label reads `part.approval` and
  `metadata.permission.reply` (the label #1447 added).
- `harness/src/claude/chat.ts`: `CLAUDE_CODE_MCP_TOOL_IDLE_TIMEOUT: '0'`.

**Kept:** the `Permission` service, `CLAUDE_ASK_RULES` and Claude's `auto` mode, the `permissionDecision` RPC,
`askForHarness`, `assertOutsideAgent`, `promptPermission` / `answerPrompt`, the strip component.

**Added:** `@conciv/types/permission-rows`, the engine runner `followPermissionRows`, `permission.cancelled`, the
hydrate step that cancels dead rows.

## Proof

- Machine and readers: unit tests for every transition and fold.
- Engine (`permission.it.test.ts`): plugin ask once / always / reject, and a stopped ask, each read back from a
  reload; a Claude prompt-tool ask carries `tool_use_id`; an ACP ask through a fake ACP agent carries `toolCallId`; a
  pending row with no open request is cancelled on hydrate; no model request contains the continuation text.
- Browser (`pane.e2e`): the strip, `allowed` / `allowed always` labels, a reload.
- Real run in Firefox: a Claude `rm -r /tmp/…` ask answered after more than 5 minutes, then a reload.
