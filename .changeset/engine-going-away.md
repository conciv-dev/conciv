---
'@conciv/client': patch
---

The widget does not reconnect to an engine that closed its socket with 1001 (going away, a graceful stop): it shows offline and opens again on Retry, when the page is shown again, or on a reload, so a page the dev server is about to reload no longer knocks on the engine port while the engine restarts.
