---
'@conciv/app': patch
'@conciv/backend-defaults': patch
'@conciv/protocol': patch
'@conciv/plugin-tanstack': patch
'@conciv/errors': patch
'@conciv/types': patch
---

A named widget's navigation history lives in the engine's database, keyed by the widget id and the browser tab id; the tab keeps only its id in `sessionStorage`. After a reload the widget boots as before and, once the engine trusts the browser, goes back to the screen and the back stack it left, unless the user has already moved. A tab opened from another (a duplicate or a popup) gets a derived id, `<original id>.<new segment>`, and starts from the original's history. Only the last page to read a tab's history writes it, so a late write from the page before a reload never overwrites the reloaded page. The engine forgets a tab's history after it goes unseen for `historyRetention` (new config option, default `30d`) and keeps at most 200 tabs per widget. New rpc procedures `history.read` and `history.write`; the TanStack plugin's tab ids accept derived ids.
