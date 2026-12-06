# The widget history is saved as a log of changes

Status: spec for the maintainer, 2026-12-06. Follows #1406, which keeps a named widget's history in the engine's
SQLite. Agreed with the maintainer before #1406 merged: "follow up, we want to merge it first".

## Today

- `createStoredHistory` (`packages/storage-history/src/storage-history.ts`) runs the router on an in-memory stack
  (`stack.ts` `step`) and reports every change as the whole stack.
- The persistence machine (`history-persist-machine.ts`) writes that whole stack, encoded by `codec.ts`, through
  `history.write({widget, tab, writer, value})`. Up to 100 entries, about 10 to 20 KB, on every navigation, and the
  engine rewrites the whole value each time.
- The engine (`backend-defaults/src/core/history/history.ts`) stores one opaque string per (widget, tab) in
  `widget_history.value`.

## The change

The widget sends only what changed, as commands. The engine keeps them as an append-only log per (widget, tab). The
widget replaces the log with a snapshot of the whole stack when the log gets long or when it cannot be sure what the
engine holds. This is how Chrome saves its tabs' navigation (`SessionService`: commands such as
`UpdateTabNavigation`, `SetSelectedNavigationIndex` and `TabNavigationPathPruned`, and a rebuild that rewrites the
file from a snapshot every so many writes or after a failed one).

### Commands (`@conciv/protocol/schema/browser-tab`)

A command is absolute: it names positions, not moves.

- `{type: 'entry', index, href, state}`: the entry at `index` becomes `{href, state}`; `index` may be one past the
  end, which appends.
- `{type: 'index', index}`: the current entry.
- `{type: 'prune', from}`: entries at `from` and after are dropped.
- `{type: 'drop', count}`: the first `count` entries are dropped (a push past the 100-entry cap).

`state` is the router's history state without `__TSR_index`: replay numbers the entries itself, as `codec.ts` does
today. `index`, `from` and `count` are integers from 0 to 100; `href` is at most 16,384 characters.

### Pure parts (`@internal/storage-history`, `history-log.ts`)

- `commandsFor(previous: Stack, event: StackEvent): HistoryCommand[]`, by the same rules as `step`:
  - push: `drop` when the push goes past the cap, then `prune` the forward entries, `entry` at the new index, and
    `index`;
  - replace: `entry` at the current index;
  - go: `index`, or nothing when the index does not move.
- `snapshotCommands(stack: Stack): HistoryCommand[]`: an `entry` for each entry, then `index`.
- `replay(commands: readonly HistoryCommand[]): Stack`: applies the commands to an empty list, numbers the entries,
  keeps the last 100, and clamps the index. It never throws. A command that does not fit (an `entry` past the end, an
  `index` out of range) is skipped, and an empty result is `emptyStack()`.
- The rule the tests hold: `replay([...snapshotCommands(s), ...commandsFor(s, e)])` equals `step(s, e)` for every
  event, past the cap too.

`codec.ts` and its tests are deleted. Nothing stores the encoded stack any more.

### The engine: a dumb log

- `widget_history` keeps `widget`, `tab`, `writer`, `seen_at` and loses `value`.
- New table `widget_history_command`: `widget`, `tab`, `seq` (integer), `command` (JSON text). The primary key is
  `(widget, tab, seq)`. It has a foreign key to `widget_history (widget, tab)` with `on delete cascade`, so the
  retention cleanup and the 200-rows-per-widget cap remove a tab's commands with its row. Foreign keys are on
  (`db/README.md`).
- The migration drops the existing history rows. Pre-release, no back-compat (AGENTS.md).
- `history.read({widget, tab, writer})` answers `{commands, created}`. The engine never replays. As today, a read
  makes the reader the row's writer, and the first read of a derived tab id copies the nearest ancestor's commands
  (`INSERT ... SELECT`) in the same transaction. `created` is true when no ancestor had a row.
- `history.append({widget, tab, writer, commands, truncate})` answers `'written' | 'taken' | 'gone' | 'full'`. In one
  transaction it does the following:
  - it checks the writer as `write` does today;
  - with `truncate`, it deletes the tab's commands first;
  - it appends the commands after the highest `seq`;
  - it refreshes `seen_at`.
- `full`: an append without `truncate` that would take the tab past 1,000 commands is refused and changes nothing.
  The widget then rebuilds. A trusted browser with a bug cannot grow a log without end.
- zod at the door: at most 200 commands per append, and the encoded input at most 256 KiB
  (`WIDGET_HISTORY_MAX_BYTES`, reused).
- `history.write` and `WidgetHistoryValue` are deleted.
- A hub-origin request is refused for `history.append` just as it is today for `history.write`
  (`engine/api/rpc/mount.ts` `WIDGET_HISTORY_PROCEDURES`, its README line, `router.it.test.ts`). An outside agent
  never reads or rewrites a widget's navigation.

### The widget

- `createStoredHistory` reports `{stack, commands, user}`; it computes the commands with `commandsFor` before it
  applies `step`. `restore(stack)` still reports nothing.
- The adapter becomes `{read: () => Effect<{commands, created}>, append: ({commands, truncate}) => Effect<outcome>}`,
  for both the engine adapter and the memory adapter. The engine adapter keeps its catalog errors
  (`HISTORY_NOT_READ`, `HISTORY_NOT_STORED`).
- The runtime replays what it reads and hands the machine a `Stack`, as the codec's output does today. A
  `created: true` read is never restored, as today.
- The machine keeps every rule it has: the trust wait, restore only before a user move, one request in flight, the
  `taken` stop, the `gone` re-read, the `left` flush and the dispose flush. It changes in two ways:
  - **Pending is a list of commands, plus a rebuild flag.** Changes that arrive while a request is in flight join the
    pending list, and the next request sends all of them.
  - **The next request is a rebuild** (`truncate: true`, `snapshotCommands(latest)`) in these cases:
    - the first request after a read that did not restore (the user moved first, or the read was fresh, failed or
      followed `gone`);
    - after `write-failed`, since the engine may or may not hold that batch;
    - after `full`;
    - once 100 commands have been appended since the last rebuild.

    A rebuild drops the pending commands, because the snapshot already holds them.
- No save delay. Chrome waits 2.5 s to batch disk writes. Here the engine is local, and coalescing while a request is
  in flight already batches.

### The fake engine (`packages/test-utils/src/fakes/fake-history.ts`)

It answers `read` and `append` with the same rules as the engine: arrays of commands per tab, the ancestor copy, the
writer check, `truncate`, and `full` past 1,000.

## Tests

The tests change; this spec adds no new journey.

- **storage-history unit:**
  - the replay rule above, over one scripted run (push, replace, go back, push over the forward entries, then 101
    pushes past the cap);
  - the machine table updated for the pending commands and each rebuild trigger;
  - `codec.unit.test.ts` deleted.
- **backend-defaults it** (`widget-history.it.test.ts`, the same journey rewritten):
  - read, append, read again;
  - a `taken` writer changes nothing;
  - `truncate` replaces the log;
  - a derived tab copies the ancestor's commands;
  - `full` at 1,000;
  - eviction removes the commands with the row.
- **frontend-defaults:** the existing shell journey and the real-host reload test (`e2e/vite-react/test/reload.spec.ts`)
  pass unchanged. They prove the round trip.

The budgets stay as they are.

## Review Focus

1. A request fails after the engine committed it. The next request is a rebuild, so `drop` is never applied twice.
2. 101 pushes, a reload, then Back: the restored stack equals the live one, `__TSR_index` included.
3. The user moves before the first read lands. The first request is a rebuild of their stack, not commands on top of
   the old log.
4. A derived tab appends after copying its parent's log. The parent's log is unchanged.
5. A rebuild arrives while changes are pending. Those changes are in the snapshot, not sent again.

## Not in scope

- A save delay or a byte budget per request beyond the zod limit.
- Replay on the engine. Nothing in the engine reads the history; the widget is the only reader.
