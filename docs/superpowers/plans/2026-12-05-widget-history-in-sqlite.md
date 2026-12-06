# Widget History in the Engine's SQLite Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A named widget's router history is stored in the engine's SQLite database, keyed by the widget id and the browser tab id; `sessionStorage` holds only the tab id.

**Architecture:** The tab id is claimed as #1363 does (`sessionStorage` `conciv-tab-id:<widget>`, Web Lock), as a machine; a tab opened from another gets `<parent id>.<new segment>`. The router loads its first location only once the stored history settles (the first read lands or fails, or the engine does not trust the browser). Once the engine trusts the browser, a persistence machine reads the tab's row (the engine copies the parent's row on a derived id's first read, and makes the read mount the row's only writer), restores it into the history if the user has not navigated yet, and then writes every change, one write at a time.

**Tech Stack:** drizzle-orm SQLite + drizzle-kit (`packages/backend-defaults`), oRPC (`packages/protocol/src/contract.ts`), `@tanstack/history` `createHistory`, Effect, zod, `@internal/storage-history`.

**Replaces:** `docs/superpowers/plans/2026-12-04-tab-identity-and-settings-tabs.md` (deleted on this branch) and §2-§3 of `docs/specs/tab-identity-and-settings-tabs.md`. Revised after two Codex reviews (`codex-plan-review.md`, `codex-plan-review-2.md`); this revision removes the parts those reviews found hardest to get right (pre-render trust wait, a client-side sequence fence, bending the draft persist machine, lineage truncation, legacy import) instead of patching them.

## Decisions (maintainer, fixed)

1. `sessionStorage` holds only the tab id. No history in `sessionStorage`.
2. The history lives in the engine's SQLite, keyed by (widget id, tab id).
3. A tab opened from another gets a new id built from the original's (parent id + new segment, like log span ids) and starts from the original's history.
4. The history is persisted through an adapter: the engine adapter for a named widget that can persist, a memory adapter otherwise. No option to pass another adapter from outside yet (maintainer: not needed now).
5. Effect throughout; every stateful piece is a machine in the repo's shape (pure `transition(state, event) -> {state, effects}`, unit-tested, an Effect runtime runs the effects).
6. TanStack's `createHistory` callbacks are synchronous; only the adapter's read and writes are async.

## Choices this plan makes (say if any is wrong)

1. **Boot waits for the saved history.** The router loads its first location only once the stored history settles: the row is read and, if the user has not navigated (login redirects and automatic opens do not count), the whole stack is swapped in (Back/Forward included); or the read fails; or the engine does not trust the browser, so login is reachable at once. If the user already navigated, their stack wins and is written. Once settled, nothing is restored again: a later read (after login, or after an evicted row) writes the current stack over the row. Cost: the first screen waits for one read; nothing shows a boot screen and then jumps.
2. **The engine orders writes, not the client.** A read makes the reading mount the row's writer (`writer` = a per-mount uuid). A write from any other writer is refused as stale. So a delayed write from the page before a reload can never overwrite what the reloaded page writes. Within a mount the persistence machine sends one write at a time, latest wins.
3. **The parent comes from the id itself.** A derived id's parent is the id without its last segment, so it survives reloads and is checked by the engine (no caller-supplied parent). The first read of an id with no row copies the nearest ancestor's row (or an empty stack if none has one) into a new row, in one transaction. "Starts from the original's history" means the original's last saved state at that first read.
4. **Lineage:** at most 8 segments; a fork of an 8-segment id gets a fresh root id and starts empty. No truncation.
5. **Rebind to another engine:** the old engine's writer stops at the switch; the new engine's row is read after it trusts the browser; if it has one it is restored, else the widget starts fresh there (A's stack is not copied into B).
6. **Unmount stays synchronous** (`ConcivHandle.unmount(): void`): the final write is sent, not awaited. The contract is "a reload restores the last write the engine committed".
7. **Eviction (maintainer: must be done correctly).** The engine already does retention the evlog way for its logs (`backend-defaults/src/util/observability/log-store.ts`: a retention string such as `30d`, a cleanup run at start and then on a cron at half the retention (`retentionToCron`), cutoff from Effect `Clock`, forked in the store's scope, failures logged, `deleteBefore(cutoff)`); evlog's NuxtHub cleanup task is the same shape. History reuses that machinery, with two rules: (a) time to live on last access: `seen_at` is refreshed by every read and write, rows unseen for the retention (default `30d`) are deleted, so an open or recently revisited tab never expires; (b) a cap per widget: at most 200 rows, the least recently seen deleted first, so a widget opened in many tabs within the retention stays bounded. A deleted row is never resurrected by a late write (writes update only, see choice 2); its tab simply starts fresh on its next read.
8. **No import** of the old `conciv-history:<widget>` values (pre-release, no back-compat: AGENTS.md). They are ignored.
9. **Who may call it:** any caller the engine trusts, as every other rpc; the engine derives the parent and checks the value's encoded size (256 KiB).

## Design

### Ids

- `WidgetId` (`^[A-Za-z0-9_-]{1,64}$`) moves from private `packages/app/src/mount.ts` to `@conciv/protocol/schema/browser-tab`.
- `BrowserTabId` becomes `^tab_[a-f0-9-]{36}(\.[a-f0-9-]{36}){0,7}$`; the TanStack plugin's `TabId` (`packages/plugins/tanstack/src/rpc.ts:96-102`) reuses it.
- No persistence (memory adapter) for: an unnamed widget, and a tab id that could not be saved or could not be claimed exclusively (no lock manager, a failed request, a second refusal): such an id may be shared or lost, so it gets no row.

### Engine

- Table `widget_history`: `widget`, `tab`, `value` (the codec value), `writer`, `seen_at` (last read or write), all not null; primary key `(widget, tab)`. drizzle-kit SQL and snapshot committed.
- `history.read({widget, tab, writer})` -> `{value}`: in one transaction, take the row, or create it from the nearest ancestor's row (parent = id minus last segment, walking up), or from an empty stack; set its `writer` and `seen_at`; answer the value.
- `history.write({widget, tab, writer, value})` -> `'written' | 'taken' | 'gone'`: update only where `writer` matches, never insert; `taken` means a newer mount owns the row (stale, not an error), `gone` means the row was evicted.
- Retention per choice 7.

### Tab claim (machine)

- `tab-claim-machine.ts`: events `id-read` (value | missing | unreadable), `uuid-made`, `lock-answered` (granted | refused | unavailable | failed), `id-saved` (ok | failed); effects `read-id`, `make-uuid`, `request-lock`, `save-id`. Refused: derive `<stored>.<uuid>` (or a fresh root at 8 segments), save, request once. Answer `{tab, persist: boolean}` (`persist` false per "No persistence" above).
- `tab-claim.ts` stays the runtime (sessionStorage, `navigator.locks`, the held lock and the late-grant finalizer as today).

### History and persistence (`@internal/storage-history`)

- `createStoredHistory()`: `createHistory` over the in-memory stack (`stack.ts` `step`, a pure reducer with no effects), all callbacks synchronous; it emits each change with a flag `user` (true for push/replace/go from the app, false for system moves: see choice 1) and exposes `restore(stack)` (swap the whole stack, `notify`, no change emitted) and a `destroy` callback for its owner. `WebStorage` stays exported for the tab claim and the drafts.
- `HistoryAdapter = {read: () => Effect<string, PersistenceError>; write: (value: string) => Effect<WidgetHistoryWriteOutcome, PersistenceError>}`, bound to one key, one writer and one engine binding when it is made. Engine adapter over `history.read/write`; memory adapter for no persistence.
- `history-persist-machine.ts` (new, small; the draft persist machine does not fit, per the reviews): states `waiting-trust`, `reading`, `idle`, `writing` (with the latest pending stack), `stale`, `closed`; events `trusted`, `untrusted`, `read-done`/`read-failed`, `changed {stack, user}`, `write-done {outcome}`/`write-failed`, `left`, `disposed`; effects `read`, `restore`, `write`, `log`. Rules: restore only if no `user` change happened before `read-done`; one write in flight, a newer stack replaces the pending one; `taken` -> `stale` (stop writing); `gone` -> read again (the read recreates the row with this mount as writer) and write the latest stack over it, never restore; failure keeps the latest pending and retries on the next change, on `trusted` again, and on `left`; `disposed` sends the pending write without waiting.
- The runtime (Effect, mount scope) feeds it the connection's trust changes and runs its effects through the adapter. On rebind the old runtime is closed and a new one starts for the new binding (choice 5).

## Global Constraints

- No module state; functions, not classes; no comments; no IIFEs; no new raw Solid signals or effects.
- zod at trust boundaries: the rpc input and the codec for whatever an adapter reads; the 256 KiB check on the encoded bytes.
- Catalog errors; engine failures mapped deliberately (the `persistence` texts mention browser storage today).
- Nothing in `.github/`. Dependencies added where imported; lockfile updated. Load the router-core skills before Task 4.
- Tests do what a user does; no mocks, sleeps, per-call timeouts or retries; deterministic gates for ordering; test-budget account; fold into existing journeys where one fits.

## Review Focus

1. A delayed write from the page before a reload arrives after the reloaded page's read: refused (`taken`).
2. Duplicate A to B, B reloads before its first trusted read: B still inherits (parent from the id).
3. The user navigates before the read lands: their stack wins and is written; nothing jumps.
4. Untrusted boot, login, then trust: login shows at once; after trust the row is read and the current stack written over it, nothing jumps.
5. Rebind A to B to A: no write crosses engines; each engine's own row is used.

---

### Task 1: Engine

**Files:** `packages/backend-defaults/src/db/schema.ts`; `packages/backend-defaults/drizzle/<ts>_widget_history/`; `packages/protocol/src/contract.ts` (`history.read/write`); `packages/protocol/src/schema/browser-tab.ts`; `packages/plugins/tanstack/src/rpc.ts`; `packages/backend-defaults/src/engine/api/rpc/router.ts`; eviction through the log store's retention helpers (`retentionToCron`, the cleanup fork), shared, not copied.

- [ ] it test (real uuids): read creates an empty row; write then read answers it; another tab/widget is separate; a write from a superseded writer answers `taken` and changes nothing; a derived id's first read copies the nearest ancestor (parent missing, grandparent present); a later parent write leaves the child's copy unchanged; eviction with the engine clock: a row read recently survives, an unseen aged row is deleted, the 201st row evicts the least recently seen; a late write to an evicted row answers `gone` and creates no row.
- [ ] Run, fail; implement; run, pass; gates (backend-defaults, protocol, plugin-tanstack); commit.

### Task 2: Tab claim machine

**Files:** `packages/frontend-defaults/src/runtime/browser-tab/tab-claim-machine.ts` (new), `tab-claim.ts`; `test/unit/tab-claim-machine.unit.test.ts` (new), existing `test/unit/tab-claim.unit.test.ts`.

- [ ] Machine tests per transition, including derive, the 8-segment fresh root, and `persist: false` cases. Runtime test keeps the held lock and the late grant release.
- [ ] Run, fail; implement; run, pass; gates; commit.

### Task 3: Stored history and persistence machine

**Files:** `packages/storage-history/src/storage-history.ts` (`createStoredHistory`), `adapter.ts`, `history-persist-machine.ts`, its runtime; `package.json` (effect, protocol); `test/unit/*` (the existing constructor tests updated).

- [ ] Machine tests per rule above; runtime test on the memory adapter with a test-controlled gate: one write in flight, latest wins, stale stops, failure retried.
- [ ] Run, fail; implement; run, pass; gates; commit.

### Task 4: Widget wiring

**Files:** `packages/frontend-defaults/src/frontend-defaults.tsx` (named widget: `createStoredHistory` + the runtime; rebind per choice 5; `history.destroy` on teardown for the owned history only), `packages/app/src/mount-impl.tsx` (passes `{tab, persist}`), `packages/test-utils/src/fakes/fake-engine.ts` (`history.read/write` like the real engine), `packages/frontend-defaults/test/e2e/shell.e2e.test.tsx` and `test/utils/mount-shell.tsx`.

- [ ] Shell journey: navigate to settings and a plugin view, remount with the same widget and tab, the stack restores and Back walks it; a derived tab opens on its parent's location; the user navigating before the read keeps their stack; nothing shows until the read settles, then the saved screen; a widget unmounted before its read settles loads nothing.
- [ ] Real-host `e2e/vite-react/test/reload.spec.ts` against the rebuilt widget, its reload made after an observable committed write.
- [ ] Run, fail; implement; run, pass; gates (app, frontend-defaults, test-utils, packages whose tests render the shell); commit.

### Task 5: Docs

- [ ] `docs/specs/tab-identity-and-settings-tabs.md` §2-§3; `packages/app/src/README.md`; `packages/frontend-defaults/src/README.md`; `packages/storage-history/src/README.md`, its manifest description, `packages/README.md`; backend-defaults db README; changeset (`@conciv/app`, `@conciv/backend-defaults`, `@conciv/protocol`, `@conciv/plugin-tanstack`).
