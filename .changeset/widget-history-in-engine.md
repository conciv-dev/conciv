---
'@conciv/app': patch
'@conciv/backend-defaults': patch
'@conciv/protocol': patch
'@conciv/plugin-tanstack': patch
'@conciv/errors': patch
'@conciv/types': patch
---

A named widget's navigation history lives in the engine's database, keyed by the widget id and the browser tab id; the tab keeps only its id in `sessionStorage`. After a reload the widget shows nothing until the engine has answered, then opens on the screen and the back stack it left; when the engine does not trust the browser or the read fails, it opens where it starts and a later read does not move it. A tab opened from another (a duplicate or a popup) gets a derived id, `<original id>.<new segment>`, and starts from the original's history. Only the last page to read a tab's history writes it, so a late write from the page before a reload never overwrites the reloaded page. The engine forgets a tab's history after it goes unseen for `historyRetention` (new config option, default `30d`) and keeps at most 200 tabs per widget. New rpc procedures `history.read` and `history.append`; the TanStack plugin's tab ids accept derived ids.
