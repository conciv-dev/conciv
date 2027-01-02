---
'@conciv/plugin-test-runner': patch
---

The Tests panel and live tool cards now follow test runs in Solid without starting an Effect runtime in the browser.
Reconnecting cancels the previous read, and unmounting a view stops its subscription and any read in progress.
