---
'@conciv/plugin-insights': patch
---

Insights reads its data from TanStack DB collections fed by its engine part: the Overview tiles and charts are live queries over the engine's watched results, and the Logs, Runs and Sessions tables are on-demand collections loaded page by page, updated by the live tail and by each changed run and session. The browser no longer buckets or totals a range itself. The Logs filters reach the engine as one CEL `where` (equality, `in`, `and`, `or`, `not`, comparisons and `like`/`ilike`), so the engine returns exactly the rows the table shows, and a search matches the message ignoring case.
