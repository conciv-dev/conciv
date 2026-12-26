# Persistence

The widget's persisted stores.

The files are split in two: the drafts (`drafts.ts`, `drafts-machine.ts`, `leaving-copy.ts`) and session storage are here; `storage.ts`, `persist.ts`, `persist-machine.ts` and `schema.ts` are in
`packages/frontend-app-api/src/persistence`. Paths like `pane/...` and `data/...` are relative to
`packages/frontend-defaults/src`.

## Behaviour

- A key missing from `localStorage` reads as missing and drops its entry in the read cache (`storage.ts`
  `localStorageView.getItem`); only a read that throws falls back to the cache, so a key cleared outside the app (site
  data cleared, another tab's remove) does not keep its old value in this page.
- The draft write transaction commits as soon as its document is put (`drafts.ts`, `transaction.commit()` in the
  driver's `set`). Waiting for the auto-commit needs a round trip an unloading page never gets: the put that the
  `pagehide` flush issues would be lost on a reload in Chromium and in Firefox, and the reloaded page would read the
  write before it. A write whose blobs are looked up first still needs those lookups to answer before it commits.
- `persistStore` takes a `writeLeaving` writer beside `write` (`persist.ts`): the flush when the page is left
  (`flushWhenLeaving`, on `pagehide`) and the flush when the owner is disposed (`onCleanup`) use it, so the last write a
  widget makes leaves a copy behind that a refusal cannot take with it; the flush when the page is hidden (on
  `visibilitychange` to hidden) and the batch (none for the drafts, whose store takes a zero `delay`) use `write`, so while the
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
- The draft database is never held open between calls, so one tab never blocks another tab's upgrade: each call opens
  it, runs its one transaction and closes it when that transaction settles (`drafts.ts` `connected`). A tab that is no
  longer trusted stops writing on the `writable` check, not on a closed connection: each later write or blob put
  fails, is logged, and the composer keeps what is on screen.
- An attached image is put in the draft database only when the composer accepted it (`pane/pane-attachments.ts`,
  the check on the pending attachment's status). An image the composer refused, such as one over its send limit,
  keeps its chip and gets no local copy.
- The draft store lists its document keys (`DraftStore.keys`, the driver's `keys`: `getAllKeys` on `documents`, in key
  order), used once per start to remove the local drafts of sessions the engine
  no longer has (`app/drafts-provider.tsx` `forgetGoneDrafts`).
- The draft store takes a `writable` check (`openBrowserDrafts(writable)`: `app/drafts-provider.tsx` calls it for
  `Platform.drafts: 'browser'` with `() => !useEngine().connection.locked()`), asked right after the database opens and before each write
  transaction is made (the driver's `set`, `putBlob` and `remove`); a write it refuses
  rejects. Writes are refused while the engine does not trust this browser, so no
  write lands after `clear` empties the store (`pane/README.md`).
- The draft store empties itself (`DraftStore.clear`, the driver's `clear`: one `readwrite` transaction that clears
  `documents` and `blobs`, then the in-memory text chunk caches), used when
  this browser stops being trusted by the engine (`app/drafts-provider.tsx` `forgetLocalDrafts`).
- A draft document is published only when the bytes it references are there (`drafts.ts` `write`, the driver's `set`
  taking the ids whose absence it may publish over). The first attempt permits none: a reference with no bytes leaves
  the stored document as it was, the store puts back the bytes it still holds (`restore`) and tries again, permitting
  only the ids it could not put back, which is an image whose bytes are gone for good. So an unrepairable image never
  licenses publishing text whose pieces went missing as it was written: that is logged
  (`[conciv] the draft was left as it was, the blobs it references went missing as it was written`) and rejected
  (`NOT_STORED`), and the draft the reader finds is still the one it had.
- A blob put or a document removal settles when its transaction aborts (`drafts.ts` `write`, the `abort` listener,
  which rejects): an abort without an error event, such as a quota failure at commit after the request succeeded,
  would otherwise leave the attachment chip pending and the app's one draft write chain stalled. No test covers it: the store never exposes its transaction, so an abort at commit cannot be
  made in a test without a mock.
- A draft database that does not open is logged once (`drafts.ts`, the catch on `db`), so the failure is never an
  unhandled rejection when nothing reads the store first.
- A browser where IndexedDB cannot be opened at all (no `indexedDB`, or `indexedDB.open` throws) gets no draft store
  (`drafts.ts` `openBrowserDrafts`, the one entry both the standalone app and the widget use, returns `null`): the throw is logged
  as `[conciv] drafts stay engine-only` and the app runs with drafts kept by the engine only.
- `openBrowserDrafts` gives `{store, close}`. `close` (run when the widget unmounts, `app/drafts-provider.tsx`) is
  `DraftStore.dispose` and nothing else: every call of the browser store opens the database for itself and closes it
  when its transaction settles, so none is left to close. A save still encoding (awaiting a blob hash, a data URL
  fetch, the database) lands, and the composer's leaving copy keeps its text.
- `store.disposed` (`drafts-machine.ts`) is one-way: it cancels every grace timer, revokes every image URL the store
  made, empties the retained blobs and sets `disposed`. The documents and their saves are kept, so a write in flight
  still counts as the current save and lands. The text caches are emptied once and stay empty: while `disposed`
  nothing is remembered (`drafts.ts` `remember`), so the chunk an upload or a read answers after the widget has gone is
  not kept, and a disposed store answers a read from the database alone. While `disposed`, `blob.materialized` revokes its URL at once and keeps
  no slot, so no blob is retained and no timer is ever armed again.
- A stored draft document is checked with zod, not Effect Schema, because the app checks untrusted input with zod. A document that fails the check is logged and read as absent.
- `drafts.ts` has no `media:` blobs (no media loaders, `setMediaBlobLoader`, `pinMediaBlob`,
  `createLegacyBlobReference`, or media branches in `resolveBlobUrl`, `encode` and `blobDataUrl`): conciv has no server
  media store.
- `schema.ts` and `storage.ts` validate with Standard Schema, not Effect Schema, so there are no `Persistence.struct`,
  `array`, `record`, `optional`, `fallback`, `migrate` or `legacy` helpers; a store schema is any Standard Schema, and
  `assertStoreDefinition` and `assertStoreWrite` check it. There is no local storage notice and no `draftPersistedKeys`.
