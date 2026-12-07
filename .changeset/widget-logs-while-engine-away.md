---
'@conciv/client': patch
---

While the engine is unreachable after sign-in, the widget's logs go to the browser console at the page's log level instead of to the engine, where they were dropped. Once the engine is back, the widget level the engine names, and its drain, are in force again.
