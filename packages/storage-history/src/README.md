# storage-history/src

## Overview

The conciv widget's navigation history kept in Web Storage, in three parts: a pure reducer over the history stack
(`stack.ts`), a codec at the storage edge (`codec.ts`), and a thin adapter that gives TanStack's `RouterHistory`
(`storage-history.ts`). No Effect: TanStack's history callbacks and Web Storage are synchronous.

## Interface

- `createWebStorageHistory({storage, key, onError})` (`storage-history.ts`): a `RouterHistory` holding one `Stack` in
  its closure, read once from `storage.getItem(key)`; each TanStack callback applies `step` and then saves. `onError`
  receives a catalog error: `persistence.NOT_READ({key})` when the storage throws on read or the saved value does not
  decode (the empty stack is used), `persistence.NOT_STORED({key})` when the storage throws on write (the history goes
  on in memory). The cause is attached with `causeFrom`. `createHref` returns `#` plus the widget path, so a Link's
  `href` is in-page to the host page: a host router that prefetches anchors (SvelteKit's `data-sveltekit-preload-data`)
  or an open in a new tab never asks the host for a widget route; navigation goes through the router as before.
- `step(stack, event)` (`stack.ts`): `{type: 'push', href, state}`, `{type: 'replace', href, state}`,
  `{type: 'go', delta}` (back and forward are `go` -1 and +1). `emptyStack()` is `/` at index 0.
- `decodeStack(raw)` / `encodeStack(stack)` (`codec.ts`): `null` decodes to the empty stack; bad JSON or a value that
  fails `PersistedSchema` (zod) is a failure carrying its cause.

## Invariants

- `Stack` (`stack.ts`): one array of `{href, state}` entries and an index; never parallel arrays.
- `step` push: drops the entries after `index`, appends, keeps the last `MAX_ENTRIES` (100) and renumbers every kept
  state's `__TSR_index` to its position, so the oldest kept entry cannot go back; replace changes the current entry and
  keeps the index; go clamps to [0, length-1].
- `decodeStack`: `{entries: non-empty array of {href, state?: {__TSR_index, key?}}, index: integer}`; keeps the last 100
  entries, shifts and clamps the index; a kept state keeps its fields with `__TSR_index` set to its position, an entry
  without one gets a fresh `{key, __TSR_index}`.

## Side Effects

- `createWebStorageHistory`: `storage.getItem(key)` once at creation; `storage.setItem(key, JSON)` after every push,
  replace, back, forward and go.
- `freshState` (`stack.ts`): calls `crypto.randomUUID()`.

## Verification

- Tests: `turbo run test --filter=@internal/storage-history` (`test/unit/stack.unit.test.ts`,
  `test/unit/codec.unit.test.ts`, `test/unit/storage-history.unit.test.ts`)
- Typecheck and lint: `turbo run typecheck --filter=@internal/storage-history`, then `pnpm lint` at the repo root
