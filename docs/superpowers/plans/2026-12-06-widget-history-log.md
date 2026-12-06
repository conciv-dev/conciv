# Widget History Log Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The widget saves its history as a diff of commands against what the engine holds. The engine keeps the
commands as an append-only log per (widget, tab), and the widget replays the log on read.

**Architecture:**

- Pure functions in `@internal/storage-history` (`history-log.ts`) diff two stacks into commands, snapshot a stack,
  and replay commands.
- The persistence machine tracks `base`, the stack the engine is known to hold. Its write effect carries that base,
  and the runtime turns it into an append: a diff, or a snapshot with `truncate` when the base is unknown.
- The engine stores and returns commands, and never interprets them past zod.

**Tech Stack:** drizzle-orm SQLite and drizzle-kit (`packages/backend-defaults`), oRPC (`packages/protocol`), Effect,
zod, `@tanstack/history`.

**Spec:** `docs/specs/widget-history-log.md`.

## Global Constraints

- **Code style:** functions, not classes. No `any`, `as` or `@ts-ignore`. No comments, no IIFEs, no module state.
- **Effect conventions:** follow `history.ts`: spans `core.history.*`, `Effect.orDie` on db errors, and catalog
  errors `persistenceErrors.HISTORY_NOT_READ` / `HISTORY_NOT_STORED` in the adapter.
- **Limits:** positions are integers from 0 to 100. `href` is at most 16,384 characters. At most 200 commands per
  append. An encoded append is at most `WIDGET_HISTORY_MAX_BYTES` (256 KiB). At most 1,000 commands per tab, else
  `full`. Rebuild after 50 appends. `ROWS_PER_WIDGET` stays 200.
- **Tests:** they do what a user does, against real implementations. No mocks, sleeps, retries or timeout bumps. Test
  budgets do not rise: `@internal/storage-history` stays at 5 cases.
- **Out of bounds:** nothing in `.github/`. No push, no PR.
- **Before each commit:** run `fallow audit --format json --quiet --explain --gate-marker agent` and clear a `fail`.
- **Gates:** run with `TURBO_CONCURRENCY=70%`: `turbo run test --filter=<pkg>` and `turbo run typecheck --filter=<pkg>`
  per package touched, then `pnpm test:affected` and `pnpm typecheck:affected`.

## Review Focus

1. **A coalesced request:** changes A, B and C arrive while request 1 (A) is in flight and 1 lands `written`. The next
   request is `commandsBetween(A, C)`, not a diff from B (Task 2 machine row, Task 1 rule).
2. **A failed request the engine had committed:** the next request is a snapshot with `truncate`, so a `drop` never
   applies twice (Task 2 row).
3. **A disposal while a request is in flight:** the closing write diffs from the in-flight stack if it lands
   `written`, and is a snapshot if it fails (Task 2 rows).
4. **A reload past the cap:** after 101 pushes, a reload and Back, the stack equals the live one, `__TSR_index`
   included (Task 1 rule, Task 3 shell journey).
5. **A derived tab that appends:** its parent's log is unchanged (Task 3 it test).

---

### Task 1: Commands and the pure log functions

**Files:**

- Modify: `packages/protocol/src/schema/browser-tab.ts` (add only; nothing removed yet)
- Modify: `packages/storage-history/src/stack.ts` (export `StackEntry` and `renumbered`)
- Create: `packages/storage-history/src/history-log.ts`
- Create: `packages/storage-history/test/unit/history-log.unit.test.ts`

**Interfaces:**

- Produces (protocol):
  - `HistoryCommand`, a zod discriminated union on `type`:
    - `entry`: `{index, href, state: z.looseObject({key: z.string().optional(), __TSR_key: z.string().optional()})}`
    - `index`: `{index}`
    - `prune`: `{from}`
    - `drop`: `{count}`
  - `WidgetHistoryBatch = {commands: HistoryCommand[] (max 200), truncate: boolean}`
  - `WidgetHistoryAppend = WidgetHistoryKey & WidgetHistoryBatch`, refined to at most `WIDGET_HISTORY_MAX_BYTES`
    encoded
  - `WidgetHistoryLog = {commands: HistoryCommand[]}`
  - `WidgetHistoryAppendOutcome = z.enum(['written', 'taken', 'gone', 'full'])`
- Produces (storage-history):
  - `commandsBetween(base: Stack, next: Stack): HistoryCommand[]`
  - `snapshotCommands(stack: Stack): HistoryCommand[]`
  - `replay(commands: readonly HistoryCommand[]): Stack | undefined`

- [ ] **Step 1: Write the failing test** `history-log.unit.test.ts`. Write one `test` (one budget case), named
      `'the engine’s snapshot plus the diff replays to the live stack, past the cap too, and a log that does not fit replays to what fits'`.
      Loop inside it over these rows of events from `test/utils/stack-events.ts`, each cut at a `base` position:
  1. push one;
  2. replace, at index 1 (`replace()` in `stack-events.ts` carries `__TSR_index: 1`, and `step` keeps a replaced
     entry's state as given);
  3. go back two;
  4. go back, then push over the forward entries;
  5. three pushes coalesced into one diff;
  6. 101 pushes from an empty stack, with base after push 99 and next after push 101 (drop).

  For each row:

  ```ts
  const base = before.reduce(step, emptyStack())
  const next = after.reduce(step, base)
  expect(replay([...snapshotCommands(base), ...commandsBetween(base, next)])).toEqual(next)
  ```

  Then these assertions:

  ```ts
  expect(replay([])).toBeUndefined()
  expect(
    replay([
      {type: 'entry', index: 3, href: '/x', state: {}},
      {type: 'index', index: 9},
    ]),
  ).toBeUndefined()
  const keyless = replay([
    {type: 'entry', index: 0, href: '/a', state: {}},
    {type: 'index', index: 0},
  ])
  expect(keyless?.entries[0]?.state).toEqual({key: expect.any(String), __TSR_index: 0})
  ```

- [ ] **Step 2: Run** `pnpm vitest run test/unit/history-log.unit.test.ts` in `packages/storage-history`. It should
      FAIL because the module is missing.
- [ ] **Step 3: Implement `history-log.ts`** per the spec's Pure parts.
  - Two entries match when their `href` and `state.key` are equal. An entry without a key matches nothing.
  - `entry` commands carry the state without `__TSR_index`.
  - `replay` skips an `entry` past the end and an `index` out of range, keeps the last 100 entries, renumbers them
    (`renumbered`) and clamps the index. An entry whose state has no `key` gets `freshState(position)`, as
    `decodeStack` does today. The fakes and the tests seed entries with only an `href`.
- [ ] **Step 4: Run** the same command. Expected: PASS. Then run the gates for `@conciv/protocol` and
      `@internal/storage-history`.
- [ ] **Step 5: Commit** `feat(storage-history): a history change as commands, and their replay`.

### Task 2: The machine tracks what the engine holds

**Files:**

- Modify: `packages/storage-history/src/history-persist-machine.ts`
- Modify: `packages/storage-history/src/history-persist.ts` (the runtime ignores `base` for now and still sends
  `encodeStack(stack)`, so this task stays green on today's wire)
- Test: `packages/storage-history/test/unit/history-persist-machine.unit.test.ts`

**Interfaces:**

- Consumes: `WidgetHistoryAppendOutcome` (Task 1).
- Produces:
  - `HistoryPersistEffect` write is `{type: 'write'; stack: Stack; base: Stack | undefined}`.
  - The `write-done` event carries `outcome: WidgetHistoryAppendOutcome`.
  - `REBUILD_AFTER_APPENDS = 50`, exported from the machine file.

- [ ] **Step 1: Update the table.**
  - Every existing `{type: 'write', stack: X}` becomes `{type: 'write', stack: X, base: B}`, where `B` is the
    restored `row` or the last stack answered `written`.
  - `B` is `undefined` after a read that did not restore, after `write-failed`, after `gone` and its re-read, and
    after `full`.
  - Add these rows (exact effects):
    - `'a full log is rebuilt at once'`: `[trusted, read(), system(), done('full')]` gives
      `…{write, stack: first, base: row}, {write, stack: first, base: undefined}`, ending in `writing`.
    - `'changes coalesced behind a request are sent as one diff from what the engine acknowledged'`:
      `[trusted, read(), system(), system(second), system(third), done('written')]` gives
      `…{write, stack: first, base: row}, {write, stack: third, base: first}`.
    - `'after 50 appends the next request is a rebuild'`: start with `trusted, read()`, then 50 pairs of a
      `system(…)` change and `done('written')`, then one more `system(last)`. The last effect is
      `{write, stack: last, base: undefined}`.
    - `'disposing while a request is in flight diffs the pending stack from the one in flight once it lands'`:
      `[trusted, read(), system(), system(second), disposed, done('written')]` ends with
      `{write, stack: second, base: first}`.
    - The existing `'…a write that fails is in flight sends the pending one, one last time'` row now ends with
      `{write, stack: second, base: undefined}`.
- [ ] **Step 2: Run** `pnpm vitest run test/unit/history-persist-machine.unit.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** with these state changes:
  - `idle` and `writing` carry `base: Stack | undefined` and `appends: number`;
  - `closing` carries `sending` and the `base` it was sent from;
  - `send` emits `base: appends >= REBUILD_AFTER_APPENDS ? undefined : base`.

  The outcomes:
  - `written` sets `base` to the stack that was sent. `appends` becomes 0 after a rebuild and +1 otherwise.
  - `full` resends the latest stack with `base: undefined`.
  - `write-failed` keeps the latest stack pending with `base: undefined`.

- [ ] **Step 4: Run** the test, then the `@internal/storage-history` gates. Expected: PASS.
- [ ] **Step 5: Commit** `feat(storage-history): the persistence machine knows what the engine holds`.

### Task 3: The wire, the engine log and the widget switch together

**Files:**

- **protocol:**
  - `packages/protocol/src/contract.ts`: `history.read` becomes `oc.input(WidgetHistoryRead).output(WidgetHistoryLog)`;
    `history.append` is `oc.input(WidgetHistoryAppend).output(WidgetHistoryAppendOutcome)`; `history.write` is
    deleted.
  - `browser-tab.ts`: delete `WidgetHistoryValue`, `WidgetHistoryWrite` and `WidgetHistoryWriteOutcome`.
- **engine:**
  - `packages/backend-defaults/src/db/schema.ts`: `widgetHistory` loses `value`. New `widgetHistoryCommand`
    (`widget_history_command`: `widget`, `tab`, `seq` integer, `command` text) with PK `(widget, tab, seq)` and a
    foreign key to `widget_history (widget, tab)` `on delete cascade`.
  - The migration: run `pnpm exec drizzle-kit generate --name widget_history_log` in `packages/backend-defaults`.
    Commit the SQL and the snapshot.
  - `src/core/history/history.ts`: `read` answers `{commands}`; `append` replaces `write`. Delete `EMPTY_HISTORY`.
    Export `COMMANDS_PER_TAB = 1000`.
  - `src/engine/api/rpc/router.ts`: the `append` handler.
  - `src/engine/api/rpc/mount.ts`: `WIDGET_HISTORY_PROCEDURES = ['history.read', 'history.append']`.
- **fake engine:** `packages/test-utils/src/fakes/fake-history.ts`, the same rules as the engine, in arrays.
- **widget:**
  - `packages/storage-history/src/adapter.ts`:
    `HistoryAdapter = {read: () => Effect<readonly HistoryCommand[], EvlogError>; append: (batch: WidgetHistoryBatch) => Effect<WidgetHistoryAppendOutcome, EvlogError>}`.
    The memory adapter keeps a command array.
  - `history-persist.ts`: read gives `replay(commands)` to `read-done`, and the write effect becomes an append.
  - Delete `codec.ts` and `test/unit/codec.unit.test.ts`.
- **storage-history tests:**
  - `test/utils/gated-adapter.ts`: seeded with commands, and gates appends;
  - `test/utils/stack-events.ts`: drop `storedEntries` if unused;
  - `test/unit/history-persist.unit.test.ts`: reads the href through `replay`.
- **engine tests:**
  - `packages/backend-defaults/test/it/widget-history.it.test.ts`;
  - `test/it/router.it.test.ts:205`: `outside.history.append(...)` is refused with the same message.
- **widget journeys:**
  - `packages/frontend-defaults/test/e2e/shell.e2e.test.tsx:455-600`:
    - the `history.write` handler becomes `append`;
    - seeding uses `append({..., commands: snapshotCommands(...)` or literal commands`, truncate: true})`;
    - the `read` handlers answer `{commands: [...]}`;
    - `.value).toContain('ses_saved')` becomes a check on the replayed current href.
  - `e2e/vite-react/test/reload.spec.ts:19-66`: `historyWrites` matches an append frame that carries an `entry`
    whose `href` passes `current`, answered `written`.

- [ ] **Step 1: Rewrite `widget-history.it.test.ts`** as one journey with the same title shape. It asserts:
  - a first read answers `{commands: []}`;
  - an `append` of a snapshot answers `written`, and a read answers those commands;
  - a second append without `truncate` is concatenated in order;
  - an append from a superseded writer answers `taken`, and the log is unchanged;
  - `truncate: true` replaces the log;
  - a grandchild tab's first read copies the nearest ancestor's commands, and a later append to the child leaves the
    parent's read unchanged;
  - an append that would take the log past 1,000 answers `full` and changes nothing, while the same with
    `truncate: true` answers `written`;
  - the 201st row evicts the least recently seen. An append to the evicted tab answers `gone`; after a read it
    answers `written`;
  - the retention cleanup deletes an aged row, and its re-read answers `{commands: []}`, so the cascade removed its
    commands.
- [ ] **Step 2: Run** `pnpm vitest run test/it/widget-history.it.test.ts` in `packages/backend-defaults`. Expected:
      FAIL.
- [ ] **Step 3: Implement** the protocol, engine, migration, router, mount and fake engine.
  - The ancestor copy is `INSERT INTO widget_history_command SELECT widget, <new tab>, seq, command … WHERE tab = <nearest ancestor that has a row>`.
  - `append` runs in one transaction: the writer check (as `write` did), the truncate, the count check, the insert
    from `max(seq) + 1`, and `seen_at`.
- [ ] **Step 4: Switch the widget:** the adapter, the runtime and the codec deletion. Then update the storage-history
      tests, the shell journey and the reload spec.
- [ ] **Step 5: Run the gates** for `@conciv/protocol`, `@conciv/backend-defaults`, `@internal/storage-history`,
      `@conciv/test-utils` and `@internal/frontend-defaults`, then `pnpm test:affected` and `pnpm typecheck:affected`.
      Then run the real-host reload test: `pnpm turbo run build --filter=@conciv/app`, then `reload.spec.ts` the way
      `e2e/vite-react` runs its tests. Expected: all PASS, and the budgets unchanged
      (`pnpm conciv-publish check-test-budget`).
- [ ] **Step 6: Commit** `feat(backend-defaults, storage-history): the widget history is a log of commands the widget appends`.

### Task 4: Docs and changeset

**Files:**

- **storage-history:** `packages/storage-history/src/README.md` and the `package.json` `description`. The README
  changes:
  - Overview and Interface: `history-log.ts` replaces `codec.ts`, and the adapter is `read` / `append`;
  - Invariants: "decoded and was not fresh" becomes "the log replayed to a stack"; the write invariants describe
    `base` and the rebuild triggers;
  - Verification lists the test files.
- **frontend-defaults:** `packages/frontend-defaults/src/README.md:13,30` (`history.append`).
- **engine:**
  - `packages/backend-defaults/src/db/README.md:10`: the two tables and the migration name;
  - `src/engine/api/rpc/README.md:23`: `history.append`.
- **specs:** `docs/specs/tab-identity-and-settings-tabs.md:81-85`, the engine bullet now points to
  `docs/specs/widget-history-log.md`.
- **changeset:** `.changeset/widget-history-log.md` naming `@conciv/app`, `@conciv/backend-defaults` and
  `@conciv/protocol`.

- [ ] **Step 1: Write the docs and the changeset.** Run
      `pnpm conciv-publish check-changesets --require-coverage --base origin/main`, `pnpm lint` and `pnpm format`.
      Expected: clean.
- [ ] **Step 2: Commit** `docs: the widget history log`.
