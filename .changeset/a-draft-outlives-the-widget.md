---
'@conciv/app': patch
---

A draft typed in the moment before the host page unmounts the widget is kept whole. The local draft store no longer holds one IndexedDB connection for its lifetime and close it at unmount: every operation opens the database, runs its transaction and closes when the transaction completes, so a write promised during Solid's dispose has nothing to race. Before, that write reached a connection already closing and threw `InvalidStateError`, and between a sixth and a half of unmounts lost the tail of the message. The sweep of blobs no draft references still runs once per widget, as the store's first operation, and every other operation waits for it. Disposing the store also drops its cached draft text, and a store that has been disposed answers with no blob URL rather than one it has already revoked.
