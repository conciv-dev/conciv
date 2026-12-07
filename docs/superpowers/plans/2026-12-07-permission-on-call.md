# Every permission ask is one TanStack approval row: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every permission ask is saved as TanStack's `sandbox.approval` row, answered live, and the call that asked
shows `allowed` / `allowed always` after a reload; conciv's card events and their upkeep are deleted.

**Architecture:** `Permission` bus events (`asked`, `replied`, new `cancelled`) feed one pure machine in
`@conciv/types/permission-rows`. An engine runner shows and stores each row it returns. The client reads pending asks
and per-call answers from those rows in the thread, through two pure readers in the same module. The answer path stays
live: `Permission.assert` waits, the click goes through `permissionDecision`.

**Tech Stack:** TypeScript, Effect, `@tanstack/ai` (`sandboxApprovalActivity`), Solid, vitest.

**Spec:** `docs/superpowers/specs/2026-12-07-permission-on-call-design.md`

## Global Constraints

- Work in a new worktree `/Users/omri/Public/web/aidx-permission-rows`, branch `feat/permission-rows` from
  `origin/main` (dc2aa082c1 or later); run `pnpm install` there. Copy the spec and this plan into it and commit them
  first.
- Commit locally only. Do NOT push, do NOT open a PR, never `git stash`.
- Implementers do not run tests; they may typecheck, lint, build. The orchestrator runs every test step.
- Before each commit: `fallow audit --format json --quiet --explain --gate-marker agent`; fix a `fail`.
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Code style: functions not classes, no IIFE, no comments, no `any` / `as` / `@ts-ignore`, no raw `createSignal` /
  `createEffect`, UnoCSS tokens only, no new CSS. No module-level state: the runner's machine state is created by the
  runner.
- No change to `ui-kit-system`. The one `ui-kit-chat` source change is `tool-row.ts` (the label #1447 added) and the
  fold call in `store/grouping.ts`.
- Row id `sandbox.approval:<requestId>`; content `{approvalId, title, status: 'pending' | 'granted' | 'denied',
  detail: {toolCallId?, input, always, reply?: 'once' | 'always', ended?: 'cancelled'}}`.
- Gates: `TURBO_CONCURRENCY=70% turbo run test --filter=<pkg>` and `turbo run typecheck --filter=<pkg>`; never
  unfiltered, never `--force`.

## Review Focus

1. A call that was answered must not show Allow / Deny again. `permission.tsx:40` shows the buttons only while
   `state === 'approval-requested'`, so a finished part with `approval` set is safe; Task 6 pins it: after Allow, the
   call row has no Allow button.
2. Two asks at once, one answered: the other stays in the strip and stays answerable. Tests in Task 3 (machine) and
   Task 6 (`pane.e2e`).
3. "Allow always" that clears other pending asks: each of their rows becomes `granted` with `reply: 'always'`. Test
   in Task 4.
4. Answering after the server lost the ask (restart, stopped run): the row turns cancelled, nothing throws, the strip
   drops it. Test in Task 4.
5. An ask with no matching call part (direct widget call, outside agent): the strip shows it, the fold ignores it.
   Test in Task 3.

---

### Task 1: Asks go through their call (port of 2f274f45a2, without the grant)

**Files** (2f274f45a2 in `/Users/omri/Public/web/aidx-allowed-mark`, 34 files):

- `protocol/src/schema/{permission,tool}.ts`, `backend-app-api/src/core/{permission,tool}.ts`,
  `backend-plugin-api/src/{permission.ts,effect/permission.ts,promise/adapter.ts,promise/permission.ts,promise/tool.ts}`,
  `backend-defaults/src/code-mode.ts`, `backend-defaults/src/core/tool/plugin/{server,skill,ui-agent}.ts`,
  `engine/runtime/{permission-cards,plugin-signatures}.ts`, `plugins/{ios,page,whiteboard}/src/**`, the test fixtures
  (`asking-notes`, `guarded`, `plant-shelf`, `release-train`), `apps/site` permission guide and `agent-prompts.ts`,
  READMEs and `skills/**`.
- Test: `packages/backend-defaults/test/it/permission.it.test.ts`

**Interfaces:**

- Produces: `Tool.Context.permission.assert(ask: Permission.Ask): Effect<void, EvlogError>`;
  `Permission.forCall(permission, call)` fills `sessionId`, `agent` and `source: {type: 'tool', messageId, id:
  call.id}`. `Permission.assert` returns `void` as on `main`. `Permission.invocation` is gone.
- Not ported: `Grant`, `Ref<Grant>`, the `granted` parameter of `forCall`, the approval read in `code-mode.ts`, the
  `.changeset/allowed-call-mark.md` text about labels, and all of dcfeada314.

- [ ] **Step 1:** `git cherry-pick -n 2f274f45a2`; resolve toward `main`; remove everything under "Not ported".
      `grep -rn "Grant\b\|granted\|readToolApproval\|programApproval" packages --include='*.ts'` (outside
      `node_modules`/`dist`) shows nothing that `main` does not have.
- [ ] **Step 2: Test** Keep the test 2f274f45a2 added to `permission.it.test.ts` (an Effect plugin asks through its
      call, `asking-notes`), changed to assert `request.source?.id` equals the asking call's id and that `once` lets the
      call finish, instead of reading an approval.
- [ ] **Step 3:** Orchestrator runs `turbo run test` and `typecheck` for every package touched. Expected: PASS.
- [ ] **Step 4: Commit** `feat(protocol, backend-app-api, backend-plugin-api, backend-defaults): a tool asks through its call`.

### Task 2: `permission.cancelled`

**Files:**

- Modify: `packages/protocol/src/schema/permission.ts`, `packages/backend-app-api/src/core/permission.ts`
- Test: the `backend-app-api` permission test (`grep -rln "Permission.Service" packages/backend-app-api/test`)

**Interfaces:**

- Produces: `Permission.Event.Cancelled`, type `'permission.cancelled'`, schema `{sessionId: SessionId, requestId:
  Id}`, added to `Event.Definitions`.

- [ ] **Step 1: Test** `test('an ask interrupted before an answer, and an ask open when the service closes, each publish permission.cancelled once and no replied', …)`:
      listen on the bus; run `assert` with `fallback: 'ask'` and interrupt its fiber → one `permission.cancelled` with
      its `requestId`; run another and call `close` → one `permission.cancelled`; no `permission.replied` for either.
- [ ] **Step 2:** Orchestrator runs it. Expected: FAIL (no such event).
- [ ] **Step 3:** In `permission.ts`: publish `Cancelled` where an interrupted assert deletes its pending entry
      (the `ensuring` after `Deferred.await`), and in `close` in place of `Replied` `'reject'`.
- [ ] **Step 4:** Orchestrator runs `turbo run test --filter=@conciv/backend-app-api`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(protocol, backend-app-api): an ask that ends unanswered publishes permission.cancelled`.

### Task 3: The row machine and readers

**Files:**

- Create: `packages/types/src/permission-rows.ts`; export `./permission-rows` in `types/package.json`
- Modify: move `ApprovalAsk` from `types/src/chat-event-types.ts` into `permission-rows.ts`; update its importers
- Test: `packages/types/test/permission-rows.test.ts`

**Interfaces:**

- Produces:
  - `type PermissionAsked = {requestId: string; sessionId: string; title: string; toolCallId?: string; input:
    Record<string, unknown>; always: boolean}`
  - `type PermissionEvent = {type: 'asked'; ask: PermissionAsked} | {type: 'replied'; requestId: string; reply: 'once'
    | 'always' | 'reject'} | {type: 'cancelled'; requestId: string}`
  - `type PermissionRows = Readonly<Record<string, PermissionAsked>>` (open asks by request id)
  - `type PermissionRow = {sessionId: string; chunk: ChatEvent}`, the chunk from `sandboxApprovalActivity.snapshot`
  - `transitionPermission(state: PermissionRows, event: PermissionEvent): {state: PermissionRows; rows: PermissionRow[]}`
  - `permissionRowId(requestId: string): string` → `` `sandbox.approval:${requestId}` ``
  - `pendingAsks(messages: readonly ChatMessage[]): ApprovalAsk[]`, `ApprovalAsk` shape unchanged
    (`{approvalId, toolCallId: detail.toolCallId ?? approvalId, toolName: title, input, permission: {always}}`; the
    `?? approvalId` fallback is what `readApprovalAsk` does today for an ask with no call)
  - `PermissionRowContentSchema` (zod): readers parse each row's `content` with it and skip a row that fails
  - `foldPermissionRows(messages: readonly ChatMessage[]): ChatMessage[]`

- [ ] **Step 1: Tests**
  - `asked` → one `pending` row with `detail.toolCallId`, `input`, `always`; the state holds the ask.
  - `replied` `once` → `granted`, `detail.reply: 'once'`; `always` → `reply: 'always'`; `reject` → `denied` and no
    `reply`; the state drops it.
  - `cancelled` → `denied` with `detail.ended: 'cancelled'`.
  - `replied` / `cancelled` for an unknown id → no rows, same state.
  - two `asked`, one `replied` → the other stays in the state (Review Focus 2).
  - `pendingAsks` returns the `pending` rows only, in thread order, in `ApprovalAsk` shape; a row with no
    `toolCallId` gets `toolCallId === approvalId`; a row whose content fails the schema is skipped.
  - `foldPermissionRows`: a `granted` row with `reply: 'always'` sets `approval: {id: requestId, needsApproval: true,
    approved: true}` and `metadata.permission.reply: 'always'` on the tool-call part with that id, also on a child
    part of a program folded by `foldCodeModeRows`; a `denied` row sets `approved: false`; a row whose `toolCallId`
    matches no part changes nothing (Review Focus 5); a `pending` row changes nothing.
- [ ] **Step 2:** Orchestrator runs `pnpm vitest run test/permission-rows.test.ts` in `packages/types`. Expected: FAIL.
- [ ] **Step 3:** Implement with `sandboxApprovalActivity` from `@tanstack/ai`. Rows are the `role: 'activity'`
      messages with `activityType === 'sandbox.approval'`.
- [ ] **Step 4:** Orchestrator runs it. Expected: PASS.
- [ ] **Step 5: Commit** `feat(types): one machine turns permission events into TanStack approval rows`.

### Task 4: The engine saves rows; dead rows are cancelled

**Files:**

- Create: `packages/backend-defaults/src/engine/runtime/permission-rows.ts`
- Modify: `engine/app.ts` (start the runner next to `followPermissionCards`, line 960 on `main`; the cards stay until
  Task 6), `backend-defaults.ts` (hydrate), `engine/runtime/permission-cards.ts` (`decidePermissionCard` on `'gone'`)
- Test: `packages/backend-defaults/test/it/permission.it.test.ts`

**Interfaces:**

- Consumes: Task 2's `Cancelled`; Task 3's `transitionPermission`, `pendingAsks`, `permissionRowId`.
- Produces:
  - `followPermissionRows(deps: {show: (sessionId: SessionId, chunk: ChatEvent) => void; store: (sessionId:
    SessionId, chunk: ChatEvent) => Promise<void>}): Effect<Bus.Unsubscribe, never, Bus.Interface>`. It owns a `Ref`
    of `PermissionRows`. `title` from `formatCardTitle(request)`, `toolCallId` from `request.source?.id`, `always`
    from `(request.save?.length ?? 0) > 0`. `show` is `stream.publish`. `store` is the plane's `storeActivity`, never
    `saveActivity`: `saveActivity` waits for live runs to settle (`chat-server.ts:1102`), and the run is waiting on
    this ask.
  - `deadRows(openIds: ReadonlySet<string>, messages: readonly ChatMessage[]): ChatEvent[]` (pure, same file): one
    cancelled snapshot for each `pending` row whose request id is not open. Hydrate takes the open ids from
    `Permission.forSession`, stores these snapshots, and returns the thread with them applied. `decidePermissionCard`
    on `'gone'` stores the cancelled snapshot for that id.

- [ ] **Step 1: Tests** (extend the test at line 124 on `main`, `a plugin lists, reads and answers…`, and the stop
      test at line 26):
  - after each answer, read the thread from a fresh hydrate: `once` → row `granted`, `reply: 'once'`; `always` →
    `reply: 'always'`, and a second pending ask the new rule covers is `granted` with `reply: 'always'` (Review Focus
    3); `reject` → `denied`; each row's `detail.toolCallId` is the asking call's id;
  - a program call stopped while it waits → its row is `denied` with `ended: 'cancelled'` after a reload;
  - `test('a pending row whose ask is gone is cancelled on hydrate, and an answer to it returns false', …)`: store a
    `pending` row for an id `Permission` does not hold; hydrate returns it `denied` / `ended: 'cancelled'`;
    `permissionDecision` on it returns `false` (Review Focus 4).
- [ ] **Step 2:** Orchestrator runs `pnpm vitest run test/it/permission.it.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Orchestrator runs `turbo run test --filter=@conciv/backend-defaults`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(backend-defaults): every permission ask is saved as a TanStack approval row`.

### Task 5: CLI asks name their call; Claude waits past 5 minutes

**Files:**

- Modify: `types/src/harness-types.ts:113` (`HarnessPermissionAsk.toolCallId?: string`),
  `backend-defaults/src/ai/tool-bridge-server.ts:32-43` (`PromptRequestSchema` reads `tool_use_id:
  z.string().optional()` into `toolCallId`), `harness/src/gemini-cli/gemini-cli.ts:41-50` (`toolCallId:
  request.toolCall.toolCallId`), `engine/runtime/permission-cards.ts` `askForHarness` (`source: {type: 'tool',
  messageId: undefined, id: ask.toolCallId}` when set), `harness/src/claude/chat.ts:123`
  (`CLAUDE_CODE_MCP_TOOL_IDLE_TIMEOUT: '0'` beside `MCP_TOOL_TIMEOUT`)
- Create: `backend-defaults/test/fixtures/acp/agent.mjs`, a fake ACP agent on `@agentclientprotocol/sdk` that calls
  `requestPermission` once with a fixed `toolCallId` and prints the chosen option. Add `@agentclientprotocol/sdk`
  `1.8.0` (the version `@tanstack/ai-acp` resolves) to `backend-defaults` devDependencies.
- Test: `backend-defaults/test/it/tool-bridge.it.test.ts`, `backend-defaults/test/it/permission.it.test.ts`,
  `harness/test/unit/chat.unit.test.ts`

- [ ] **Step 1: Tests**
  - `tool-bridge.it`: a prompt-tool request with `tool_use_id: 'toolu_1'` reaches `askPermission` with
    `toolCallId: 'toolu_1'` (the existing `askingToolProvisioner` pattern).
  - `permission.it`: `test("an ACP agent's permission ask waits for the click, names its tool call, and runs once allowed", …)`:
    an engine on the Gemini ACP harness whose command resolves to the fixture (`vi.stubEnv('PATH', …)` with a
    `gemini` shim); the row's `detail.toolCallId` is the fixture's; `once` makes the fixture receive the allow option.
  - `permission.it`: no model request made in this file contains `The user answered your approval requests`.
  - `chat.unit.test.ts` (next to the `MCP_TOOL_TIMEOUT` assertion at line 61): the adapter env has
    `CLAUDE_CODE_MCP_TOOL_IDLE_TIMEOUT: '0'`.
- [ ] **Step 2:** Orchestrator runs them. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Orchestrator runs `turbo run test --filter=@conciv/backend-defaults --filter=@conciv/harness`.
      Expected: PASS.
- [ ] **Step 5: Commit** `fix(harness, backend-defaults): a CLI's ask names its tool call, and Claude waits for the answer past 5 minutes`.

### Task 6: The client reads rows; the card events are deleted

**Files:**

- Modify:
  - `client/src/chat/session.ts`: `pendingApprovals: () => pendingAsks(messages())`; delete `buildAsk`, `arrived`,
    `served.pending`.
  - `client/src/chat/chat-connection.ts:316-328`: delete the card `notice`.
  - `ui-kit-chat/src/store/grouping.ts:45`: `foldPermissionRows(foldCodeModeRows(messages))`.
  - `ui-kit-chat/src/tools/primitives/tool-row.ts`: when the mark is `pass` and `part.approval?.approved === true`,
    `meta` is `'allowed always'` if `metadata.permission.reply === 'always'`, else `'allowed'`; a result outcome wins.
  - `test-utils/src/fakes/fake-chat.ts`: asks run through `transitionPermission`; rows are pushed as
    `ACTIVITY_SNAPSHOT` and kept in the session history, so `hydrate` returns them in `messages`;
    `permissionDecision` answers by id.
  - Readers of `hydrate().pendingApprovals` read `pendingAsks(hydrate().messages)`: `engine-kit/src/harness-engine.ts:295`,
    `frontend-defaults/test/utils/engine-client.ts:26`, `cli/test/it/hub.it.test.ts:75,158,162,269`,
    `backend-defaults/test/it/router.it.test.ts:289`, `client/test/e2e/session.e2e.test.ts`.
- Delete: everything under "Deleted" in the spec: `approvalRequestedEvent`, `approvalSettledEvent`,
  `readApprovalAsk`, `readApprovalSettled`; `ChatPendingApprovalSchema` and `pendingApprovals` on hydrate;
  `pendingPermissions` / `pendingCards` and the `catchUp` ask replay; `buildCard`, `showCard`, `dropCard`,
  `followPermissionCards`, `pendingPermissionCards`, `settlingAsks` and their callers (`engine/app.ts:861,960,1001`,
  `router.ts:229`).
- Test: `frontend-defaults/test/e2e/pane.e2e.test.tsx`

- [ ] **Step 1: Tests** (extend the existing permission tests in `pane.e2e`):
  - Ctrl+Enter on an ask → the call row reads `allowed` and shows no Allow button (Review Focus 1);
  - the outside-agent test's Allow always → the strip empties and the session's attention notice goes;
  - two asks: Allow once on the first → the second stays in the strip; Deny on it (Review Focus 2);
  - remount on the same fake engine → the labels and a still-pending ask come back;
  - a call that needed no ask reads `ok`.
- [ ] **Step 2:** Orchestrator runs `pnpm vitest run test/e2e/pane.e2e.test.tsx` in `frontend-defaults`. Expected: FAIL.
- [ ] **Step 3:** Implement and delete. Then `grep -rn "approvalRequestedEvent\|approvalSettledEvent\|readApprovalAsk\|readApprovalSettled\|settlingAsks\|followPermissionCards\|pendingPermissionCards\|ChatPendingApproval\|pendingCards" packages --include='*.ts' --include='*.tsx'`
      outside `node_modules`/`dist` returns nothing.
- [ ] **Step 4:** Orchestrator runs `pnpm test:affected` and `pnpm typecheck:affected` with `TURBO_CONCURRENCY=70%`.
      Expected: PASS.
- [ ] **Step 5: Commit** `feat(client, ui-kit-chat, frontend-defaults, test-utils): the chat reads asks and answers from the approval rows; the card events are gone`.

### Task 7: Docs, changeset, real run

**Files:**

- Modify: docs that name the card events or `pendingApprovals`
  (`grep -rln "approval-requested\|approval-settled\|pendingApprovals" packages apps docs --include='*.md' --include='*.mdx'`).
- Create: `.changeset/permission-rows.md` naming the changed `@conciv/*` packages (`@conciv/app` for
  frontend-defaults).

- [ ] **Step 1:** Update the docs; add the changeset; `pnpm conciv-publish check-changesets --require-coverage --base origin/main`,
      `pnpm lint`, `pnpm format` and fallow pass.
- [ ] **Step 2: Commit** `docs: permission asks are TanStack approval rows`.
- [ ] **Step 3 (orchestrator, Firefox):** build the widget (`pnpm turbo run build --filter=@conciv/app`), start the
      dev app; create `/tmp/conciv-ask-check`, have Claude run `rm -r /tmp/conciv-ask-check`, wait more than 5 minutes,
      click Allow once: the folder is gone and the Bash row reads `allowed`; reload: still `allowed`. Then a whiteboard
      or page tool ask answered Allow always reads `allowed always` after a reload. Record a short video for the PR.
