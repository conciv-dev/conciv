# storage-history/src

## Overview

The conciv widget's navigation history and its persistence: a pure reducer over the history stack (`stack.ts`), a
codec at the persistence edge (`codec.ts`), a TanStack `RouterHistory` over the in-memory stack
(`storage-history.ts`), and the machine that keeps the stack in the engine (`history-persist-machine.ts`, run by
`history-persist.ts` through an adapter from `adapter.ts`). TanStack's history callbacks are synchronous; only the
adapter's read and writes are async (Effect).

## Interface

- `createStoredHistory()` (`storage-history.ts`): `{history, changes, restore, reset, settled, settle}`. `history` is a `RouterHistory` that
  starts at `/`; each TanStack callback applies `step` and reports `{stack, user}` to every `changes` listener. A push or
  replace whose router state carries `SYSTEM_MOVE` (`{conciv: 'system'}`) is reported with `user: false` and the marker
  is dropped from the kept state; every other move (back, forward and go included) is the user's. `restore(stack)`
  swaps the whole stack and notifies the router, with no report; `reset()` is `restore(emptyStack())`. `settled` is a
  promise its owner resolves once with `settle()`. `history.destroy()` drops every listener.
- `HistoryAdapter` (`adapter.ts`): `read(): Effect<{value, created}, EvlogError>`, `write(value): Effect<{applied},
  EvlogError>`. `engineHistoryAdapter(rpc, {widget, tab}, {readTimeoutMs})` makes its `writer` uuid when made and calls `history.read` (with the
  read's abort signal, so an interrupted read cancels the call) / `history.write`; a failed call is `persistence.HISTORY_NOT_READ` / `HISTORY_NOT_STORED`, and a read the engine has not answered within `readTimeoutMs` is cancelled and fails as `HISTORY_NOT_READ`, so a connected engine that never answers still lets the history settle. `memoryHistoryAdapter()`
  answers the last written value (`created: false`), or the empty stack (`created: true`) before any write, and
  always applies.
- `persistHistory({adapter, changes, restore, settled, trust})` (`history-persist.ts`, `Effect.fn('History.persist')`, needs a
  `Scope`): feeds the machine the history's changes, the trust changes (`'trusted' | 'checking' | 'untrusted'`) and `left` (`pagehide`, `visibilitychange`
  hidden), and runs its effects (`settled` for the machine's `settled`); closing the scope unsubscribes, sends `disposed` and
  interrupts a pending read.
- `transitionHistoryPersist(state, event)` (`history-persist-machine.ts`): states `waiting-trust`, `reading`, `idle`,
  `writing`, `stale`, `closing`, `closed`; events `trusted`, `checking`, `untrusted`, `read-done {stack}`, `read-failed`, `changed {stack,
  user}`, `write-done {applied}`, `write-failed`, `left`, `disposed`; effects `read`, `restore`, `write`, `log`, `settled`.
- `step(stack, event)` (`stack.ts`): `{type: 'push', href, state}`, `{type: 'replace', href, state}`,
  `{type: 'go', delta}`. `emptyStack()` is `/` at index 0.
- `decodeStack(raw)` / `encodeStack(stack)` (`codec.ts`): `null` decodes to the empty stack; bad JSON or a value that
  fails `PersistedSchema` (zod) is a failure carrying its cause.
- `WebStorage` (`storage-history.ts`): the `getItem`/`setItem` view of a Web Storage, used by the tab claim and the
  drafts.

## Invariants

- The machine reads only once trusted, and restores only when no `user` change came before `read-done`, the history had
  not settled before it, and the row decoded and was not fresh (`read-done` carries no stack otherwise); else it writes
  the latest stack.
- One write in flight; a newer change replaces the pending one. `applied: false` (a newer mount read the row) moves to
  `stale`, which writes nothing more. A failed write keeps the latest stack pending and sends it on the next change, on
  `trusted` again and on `left`; a failed read reads again on the same three. Changes while untrusted wait for trust.
  The first of `read-done`, `read-failed` and `untrusted` (while waiting for trust) emits `settled`, once per machine
  (after `restore` when it restores, after the write when it writes); `checking` does not. `disposed` closes: from `idle` it sends the pending write without waiting; from `writing` with a stack pending it
  goes to `closing`, which sends that stack once the write in flight lands applied or fails (one last try) and sends
  nothing when it lands stale; from `writing` with nothing pending it closes at once.
- The runtime forks reads into the caller's scope (`Effect.forkIn`), so closing it interrupts a pending read and that
  read dispatches nothing; it runs writes with `Effect.runFork`, outside the scope, so the writes sent at and after
  `disposed` are not interrupted when the scope closes and their results still reach the machine.
- `Stack` (`stack.ts`): one array of `{href, state}` entries and an index; never parallel arrays.
- `step` push: drops the entries after `index`, appends, keeps the last `MAX_ENTRIES` (100) and renumbers every kept
  state's `__TSR_index` to its position, so the oldest kept entry cannot go back; replace changes the current entry and
  keeps the index; go clamps to [0, length-1].
- `decodeStack`: `{entries: non-empty array of {href, state?: {__TSR_index, key?}}, index: integer}`; keeps the last 100
  entries, shifts and clamps the index; a kept state keeps its fields with `__TSR_index` set to its position, an entry
  without one gets a fresh `{key, __TSR_index}`.

## Side Effects

- `persistHistory`: the adapter's reads and writes; `log.warn` (`persistence`) for a failed read or write and for a
  saved value that does not decode; `pagehide` and `visibilitychange` listeners while it runs.
- `engineHistoryAdapter`, `freshState` (`stack.ts`): call `crypto.randomUUID()`.

## Verification

- Tests: `turbo run test --filter=@internal/storage-history` (`test/unit/stack.unit.test.ts`,
  `test/unit/codec.unit.test.ts`, `test/unit/storage-history.unit.test.ts`,
  `test/unit/history-persist-machine.unit.test.ts`, `test/unit/history-persist.unit.test.ts`)
- Typecheck and lint: `turbo run typecheck --filter=@internal/storage-history`, then `pnpm lint` at the repo root
