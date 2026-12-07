---
'@conciv/types': patch
'@conciv/client': patch
'@conciv/app': patch
---

Under a test config that sets CONCIV_TEST, MIN_DELAY keeps its 300 ms show delay and drops its 500 ms minimum hold, so minDelay and the router's pending pane read one value and nothing else checks for tests.
