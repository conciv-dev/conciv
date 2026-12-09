# storage-history/src

## Overview

The conciv widget's navigation history and its persistence: a pure reducer over the history stack (`stack.ts`), the
log of commands kept in the engine (`history-log.ts`), a TanStack `RouterHistory` over the in-memory stack
(`storage-history.ts`), and the machine that keeps the stack in the engine (`history-persist-machine.ts`, run by
`history-persist.ts` through an adapter from `adapter.ts`). TanStack's history callbacks are synchronous; only the
adapter's read and appends are async (Effect).

## Interface

- `createStoredHistory()` (`storage-history.ts`): `{history, changes, restore, reset, settled, settle}`. `history` is a `RouterHistory` that
  starts at `/`; each TanStack callback applies `step` and reports `{stack, user}` to every `changes` listener. A push or
  replace whose router state carries `SYSTEM_MOVE` (`{conciv: 'system'}`) is reported with `user: false` and the marker
  is dropped from the kept state; every other move (back, forward and go included) is the user's. `restore(stack)`
  swaps the whole stack and notifies the router, with no report; `reset()` is `restore(emptyStack())`. `createHref` returns `#` plus the widget path, so a Link's
  `href` is in-page to the host page: a host router that prefetches anchors (as SvelteKit does)
  or an open in a new tab never asks the host for a widget route; navigation goes through the router as before. `settled` is a
  promise its owner resolves once with `settle()`. `history.destroy()` drops every listener.
- `HistoryAdapter` (`adapter.ts`): `read(): Effect<readonly HistoryCommand[], EvlogError>`, `append({commands,
  truncate}): Effect<'written' | 'taken' | 'gone' | 'full', EvlogError>`. `engineHistoryAdapter(rpc, {widget, tab})` makes its `writer` uuid when made and calls `history.read` (with the
  read's abort signal, so an interrupted read cancels the call) / `history.append`; a failed call is `persistence.HISTORY_NOT_READ` / `HISTORY_NOT_STORED`. `memoryHistoryAdapter()`
  keeps the commands it was given (`truncate` replaces them), reads them back (none before any append), and always
  answers `written`.
- `persistHistory({log, adapter, changes, restore, settled, trust})` (`history-persist.ts`, `Effect.fn('History.persist')`, needs a
  `Scope`): feeds the machine the history's changes, the trust changes (`'trusted' | 'checking' | 'untrusted'`) and `left` (`pagehide`, `visibilitychange`
  hidden), and runs its effects (`settled` for the machine's `settled`); closing the scope unsubscribes, sends `disposed` and
  interrupts a pending read.
- `transitionHistoryPersist(state, event)` (`history-persist-machine.ts`): states `waiting-trust`, `reading`, `idle`,
  `writing`, `stale`, `closing`, `closed`; events `trusted`, `checking`, `untrusted`, `read-done {stack}`, `read-failed`, `changed {stack,
  user}`, `write-done {outcome}`, `write-failed`, `left`, `disposed`; effects `read`, `restore`, `write {stack, base}`, `log`, `settled`.
- `step(stack, event)` (`stack.ts`): `{type: 'push', href, state}`, `{type: 'replace', href, state}`,
  `{type: 'go', delta}`. `emptyStack()` is `/` at index 0.
- `commandsBetween(base, next)` / `snapshotCommands(stack)` / `replay(commands)` (`history-log.ts`): the commands
  (`entry`, `index`, `prune`, `drop`, from `@conciv/protocol/schema/browser-tab`) that turn `base` into `next`; the
  commands that build `stack` from nothing; the stack a log builds, or `undefined` when it holds no entry.
- `WebStorage` (`storage-history.ts`): the `getItem`/`setItem` view of a Web Storage, used by the tab claim and the
  drafts.

## Invariants

- The machine reads only once trusted, and restores only when no `user` change came before `read-done`, the history had
  not settled before it, and the log replayed to a stack (`read-done` carries no stack otherwise); else it writes
  the latest stack.
- The machine keeps `base`, the stack the engine is known to hold, or `undefined` when it does not know. A restore sets
  it to the restored stack and a `written` answer to the stack that was sent. A write with a `base` sends
  `commandsBetween(base, stack)`; a write without one is a rebuild, `snapshotCommands(stack)` with `truncate: true`.
  `base` is dropped, so the next write rebuilds, after a read that did not restore, after a failed write (the engine
  may or may not hold it), after `full` (the engine holds 1,000 commands for the tab), and after
  `REBUILD_AFTER_APPENDS` (50) appends since the last rebuild. Changes coalesced while a write is in flight give one
  diff from what the engine acknowledged.
- One write in flight; a newer change replaces the pending one. `taken` (a newer mount read the row) moves to `stale`,
  which writes nothing more. `gone` (the engine evicted the row: unseen for the retention, or past the widget's 200 rows)
  reads the row again (waiting for trust first when the engine does not trust the browser), keeping the stack it sent
  or the newer one pending as the latest: the read makes the row and this
  mount its writer, and since the history has settled the read writes that stack instead of restoring, so the live
  widget keeps saving with no move the user sees. A write never makes a row, so only a live mount brings an evicted row
  back. A re-read never takes a row from a live writer: one live mount per (widget, tab) exists, since the tab id is
  claimed with a Web Lock (`claimBrowserTab`, frontend-defaults). A failed write keeps the latest stack pending and sends it on the next change, on
  `trusted` again and on `left`; a failed read reads again on the same three. Changes while untrusted wait for trust.
  The first of `read-done`, `read-failed` and `untrusted` (while waiting for trust) emits `settled`, once per machine
  (after `restore` when it restores, after the write when it writes); `checking` does not. `disposed` closes: from `idle` it sends the pending write without waiting; from `writing` with a stack pending it
  goes to `closing`, which sends that stack once the write in flight lands `written`, `full` or fails (one last try, a rebuild after
  `full` or a failure) and sends nothing when it lands `taken` or `gone` (a disposed mount never reads again); from `writing` with nothing pending it closes at once.
- The runtime forks reads into the caller's scope (`Effect.forkIn`), so closing it interrupts a pending read and that
  read dispatches nothing; it runs writes with `Effect.runFork`, outside the scope, so the writes sent at and after
  `disposed` are not interrupted when the scope closes and their results still reach the machine.
- `Stack` (`stack.ts`): one array of `{href, state}` entries and an index; never parallel arrays.
- `step` push: drops the entries after `index`, appends, keeps the last `MAX_ENTRIES` (100) and renumbers every kept
  state's `__TSR_index` to its position, so the oldest kept entry cannot go back; replace changes the current entry and
  keeps the index; go clamps to [0, length-1].
- `replay`: applies the commands to an empty list and never throws; a command that does not fit (an `entry` past the
  end, an `index` out of range) is skipped. It keeps the last 100 entries, shifts and clamps the index, sets each
  state's `__TSR_index` to its position, and gives an entry without a `key` a fresh one. Two entries are the same entry
  in `commandsBetween` when their `href` and their state's `key` match.

## Side Effects

- `persistHistory`: the adapter's reads and appends; `log.warn` (`persistence`, through the `log` its caller hands it) for a failed read or append; `pagehide` and `visibilitychange` listeners while it runs.
- `engineHistoryAdapter`, `freshState` (`stack.ts`, used by `replay`): call `crypto.randomUUID()`.

## Verification

- Tests: `turbo run test --filter=@internal/storage-history` (`test/unit/stack.unit.test.ts`,
  `test/unit/history-log.unit.test.ts`, `test/unit/storage-history.unit.test.ts`,
  `test/unit/history-persist-machine.unit.test.ts`, `test/unit/history-persist.unit.test.ts`)
- Typecheck and lint: `turbo run typecheck --filter=@internal/storage-history`, then `pnpm lint` at the repo root
