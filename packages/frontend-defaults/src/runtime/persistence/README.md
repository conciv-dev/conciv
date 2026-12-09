# Persistence

The widget's persisted stores.

The files are split in two: the drafts (`drafts.ts`, `drafts-machine.ts`, `leaving-copy.ts`), the widget history's
engine binding (`widget-history.ts`) and session storage are here; `storage.ts`, `persist.ts`, `persist-machine.ts` and `schema.ts` are in
`packages/frontend-app-api/src/persistence`. Paths like `pane/...` and `data/...` are relative to
`packages/frontend-defaults/src`.

## Behaviour

- `widget-history.ts:persistWidgetHistory(stored, connection, key)` starts `persistHistory` (`@internal/storage-history`)
  in a scope of its own and answers the function that closes it. The adapter is bound to the one connection it was
  given (its own rpc client), so after a rebind no write from the old runtime reaches the new engine; trust is that
  connection's `trust.status() === 'trusted'`. No key (an unnamed widget, or `persist` false) gets the memory adapter.

- A key missing from `localStorage` reads as missing and drops its entry in the read cache (`storage.ts`
  `localStorageView.getItem`); only a read that throws falls back to the cache, so a key cleared outside the app (site
  data cleared, another tab's remove) does not keep its old value in this page.
- The draft write transaction commits as soon as its document is put (`drafts.ts`, `transaction.commit()` in the
  driver's `set`). Waiting for the auto-commit needs a round trip an unloading page never gets: the put that the
  `pagehide` flush issues would be lost on a reload in Chromium and in Firefox, and the reloaded page would read the
  write before it. A write whose blobs are looked up first still needs those lookups to answer before it commits.
- `persistStore` takes a `writeLeaving` writer beside `write` (`persist.ts`): the flush when the page is left
  (`flushWhenLeaving`, on `pagehide`) uses it; the flush when the page is hidden (on `visibilitychange` to hidden), the batch (none for the drafts, whose store takes a zero `delay`) and the flush when the owner is disposed use `write`, so while the
  page lives on every write stays on the chain in order and an older chain step never lands after a newer direct
  write. The draft writer queues each write on the
  app's one draft write chain, and a write queued behind a write still in flight never opened its transaction before
  the page was gone: the `pagehide` flush has to open its transaction in the `pagehide` task, so its writer skips the
  chain (`pane/README.md`).
- The draft writer for the flush when the page is left also keeps the draft in `sessionStorage` (`leaving-copy.ts`:
  `{stamp, draft}` under `conciv-draft-leaving:<session id>`, written synchronously in the `pagehide` task before the
  IndexedDB write opens). Chromium aborts that IndexedDB write with the document whenever another transaction on the
  store, such as another tab's, is ahead of it, so on a reload nothing held the text typed since the last committed
  write. The reload reads the copy first and prefers it when it is newer than the IndexedDB copy; it is parsed with
  zod, and an entry that fails is logged and dropped; it is removed once IndexedDB holds a write made after it
  (`pane/README.md`).
- The persist machine knows the write it started and has not seen settle (`persist-machine.ts`, `writing` on the
  `clean` and `dirty` states, cleared by `write.settled` or `write.failed` for that same save). Every store listens for
  `visibilitychange` and `pagehide` for as long as it lives (`makeEventListener`). The flush when the page is left
  first sends the machine a `left` event, which starts that unsettled write again through `writeLeaving`, so a write
  still in flight when the page goes is not lost; the draft write can wait on the draft write chain, or be committing
  when the page goes, and would be lost on a reload right after typing.
- The draft store holds no open database: every read and write opens it through one `transaction(stores, mode)`
  (`drafts.ts`), which closes the connection when that transaction completes or aborts, so an unmounted widget leaves
  nothing that blocks `indexedDB.deleteDatabase('conciv-drafts')`. The startup sweep of unused blobs is the first
  transaction; every other operation waits for it. An open connection also closes when another tab opens the database
  at a newer version (the `versionchange` listener), so one old tab never blocks a newer one; the old tab's later
  opens fail, so each later write or blob put fails, is logged, and the composer keeps what is on screen.
- The store's `release` revokes every blob URL it made and clears every grace timer; the router registers
  `onCleanup(drafts.release)` right after `Platform.draftStore` creates the store.
- An attached image is put in the draft database only when the composer accepted it (`pane/pane-attachments.ts`,
  the check on the pending attachment's status). An image the composer refused, such as one over its send limit,
  keeps its chip and gets no local copy.
- The draft store lists its document keys (`DraftStore.keys`, the driver's `keys`: `getAllKeys` on `documents`, in key
  order), used once per start to remove the local drafts of sessions the engine
  no longer has (`data/app-data.ts` `forgetGoneDrafts`).
- The draft store takes a `writable` check (`openBrowserDraftStore(writable)`: `Platform.draftStore` is that factory,
  and the router calls it with `() => !lockedOut()`), asked after the startup sweep and before each write
  transaction is opened (the driver's `set`, `putBlob` and `remove`); a write it refuses
  rejects. Writes are refused while the engine does not trust this browser, so no
  write lands after `clear` empties the store (`pane/README.md`).
- The draft store empties itself (`DraftStore.clear`, the driver's `clear`: one `readwrite` transaction that clears
  `documents` and `blobs`, then the in-memory text chunk caches), used when
  this browser stops being trusted by the engine (`data/app-data.ts` `forgetLocalDrafts`).
- A blob put or a document removal settles when its transaction aborts (`drafts.ts` `write`, the `abort` listener,
  which rejects): an abort without an error event, such as a quota failure at commit after the request succeeded,
  would otherwise leave the attachment chip pending and the app's one draft write chain stalled. No test covers it: the store never exposes its transaction, so an abort at commit cannot be
  made in a test without a mock.
- A draft database that does not open is logged once (`drafts.ts`, the catch on `swept`), so the failure is never an
  unhandled rejection when nothing reads the store first.
- A browser where IndexedDB cannot be opened at all (no `indexedDB`, or `indexedDB.open` throws) gets no draft store
  (`drafts.ts` `openBrowserDraftStore`, the one entry both the standalone app and the widget use): the throw is logged
  as `[conciv] drafts stay engine-only` and the app runs with drafts kept by the engine only.
- A stored draft document is checked with zod, not Effect Schema, because the app checks untrusted input with zod. A document that fails the check is logged and read as absent.
- `drafts.ts` has no `media:` blobs (no media loaders, `setMediaBlobLoader`, `pinMediaBlob`,
  `createLegacyBlobReference`, or media branches in `resolveBlobUrl`, `encode` and `blobDataUrl`): conciv has no server
  media store.
- `schema.ts` and `storage.ts` validate with Standard Schema, not Effect Schema, so there are no `Persistence.struct`,
  `array`, `record`, `optional`, `fallback`, `migrate` or `legacy` helpers; a store schema is any Standard Schema, and
  `assertStoreDefinition` and `assertStoreWrite` check it. There is no local storage notice and no `draftPersistedKeys`.
