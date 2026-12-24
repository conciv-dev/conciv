---
'@conciv/cli': patch
---

`list_tabs` and `conciv tools tabs` now name every dev server they reached in `servers`, each with its root, its
project and branch where a page names them, and how many pages and unauthorized pages it holds. When no page is open
the answer also carries the guidance for opening one, so a server with no page open no longer reads like no server
at all.
