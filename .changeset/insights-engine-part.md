---
'@conciv/plugin-insights': patch
---

The Insights engine part answers the overview, series, rows, runs and sessions from the log store and the runs list, keeps watched overview, series and per-service error total views live with leased `watch`/`unwatch` and `results` diffs, and emits a `rowChanged` row for each run and session change; session rows carry their harness, last run and whether it is running.
