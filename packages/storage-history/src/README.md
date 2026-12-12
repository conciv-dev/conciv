# storage-history/src

## Overview

The conciv widget's navigation history and its persistence: a pure reducer over the history stack (`stack.ts`), the
log of commands kept in the engine (`history-log.ts`), the machine that keeps the stack in the engine
(`history-persist-machine.ts`), and one TanStack `RouterHistory` that holds the stack in memory and drives that machine
through an adapter (`storage-history.ts`, `adapter.ts`), the way `createBrowserHistory` keeps its stack in `window.history`.
TanStack's history callbacks are synchronous; only the adapter's read and appends are async (plain promises).

## Interface

- `createStoredHistory({adapter, log, writeDeadlineMs})` (`storage-history.ts`): `{history, ready}`. `history` is a `RouterHistory` that
  starts at `/`; each TanStack callback applies `step` and sends the machine `changed {stack, user}`. A push or replace
  whose router state carries `SYSTEM_MOVE` (`{conciv: 'system'}`) is `user: false` and the marker is dropped from the
  kept state; every other move (back, forward and go included) is the user's. The machine's `restore` swaps the whole
  stack and notifies the router; its `settled` resolves `ready`; its `log` goes to `log.warn` (`persistence`).
  `createHref` returns `#` plus the widget path, so a Link's `href` is in-page to the host page: a host router that
  prefetches anchors (as SvelteKit does) or an open in a new tab never asks the host for a widget route.
  `history.destroy()` aborts a pending read, sends the machine `disposed` (so the last pending stack is still
  written), then stops following trust and the page leaving.
- `HistoryAdapter` (`adapter.ts`): `read(signal): Promise<readonly HistoryCommand[] | EvlogError>`,
  `append({commands, truncate}, signal): Promise<'written' | 'taken' | 'gone' | 'full' | EvlogError>`, and
  `trust(listener)`, which calls `listener` with `'trusted' | 'checking' | 'untrusted'` now and on every change, and
  returns the unsubscribe. A failure is a value, never a rejection. `engineHistoryAdapter({rpc, key: {widget, tab}, trust})`
  makes its `writer` uuid when made and calls `history.read` (with the signal, so an aborted read cancels the call) /
  `history.append` (with the write's signal); a failed call is `persistence.HISTORY_NOT_READ` / `HISTORY_NOT_STORED`; its `trust` is given already in the machine's three words (the caller maps the engine's trust status). `memoryHistoryAdapter()` keeps the commands it was given (`truncate`
  replaces them), reads them back (none before any append), always answers `written` and is always trusted.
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
- One write in flight; a newer change replaces the pending one. `taken` (a newer mount read the row), and `gone` on the first write after a read again (an engine that keeps no row), move to `stale`,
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
- `createStoredHistory` gives every write `AbortSignal.timeout(writeDeadlineMs)` (3 s in the widget), so a write the engine never answers fails after that
  like any failed write, and after `destroy` nothing waits on a silent engine. It ignores a read that lands after `destroy`; the writes sent at and after `disposed` are not
  aborted, so their results still reach the machine and the closing write goes out.
- `Stack` (`stack.ts`): one array of `{href, state}` entries and an index; never parallel arrays.
- `step` push: drops the entries after `index`, appends, keeps the last `MAX_ENTRIES` (100) and renumbers every kept
  state's `__TSR_index` to its position, so the oldest kept entry cannot go back; replace changes the current entry and
  keeps the index; go clamps to [0, length-1].
- `replay`: applies the commands to an empty list and never throws; a command that does not fit (an `entry` past the
  end, an `index` out of range) is skipped. It keeps the last 100 entries, shifts and clamps the index, sets each
  state's `__TSR_index` to its position, and gives an entry without a `key` a fresh one. Two entries are the same entry
  in `commandsBetween` when their `href` and their state's `key` match.

## Side Effects

- `createStoredHistory`: the adapter's reads and appends; `log.warn` (`persistence`) for a failed read or append; `pagehide` and `visibilitychange` listeners until `destroy`.
- `engineHistoryAdapter`, `freshState` (`stack.ts`, used by `replay`): call `crypto.randomUUID()`.

## Verification

- Tests: `turbo run test --filter=@internal/storage-history` (`test/unit/stack.unit.test.ts`,
  `test/unit/history-log.unit.test.ts`,
  `test/unit/history-persist-machine.unit.test.ts`, `test/unit/history-persist.unit.test.ts`)
- Typecheck and lint: `turbo run typecheck --filter=@internal/storage-history`, then `pnpm lint` at the repo root
