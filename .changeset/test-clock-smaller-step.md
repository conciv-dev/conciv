---
'@conciv/backend-test-utils': patch
---

`engine.clock.advance` moves the test clock 50 ms per step instead of 500 ms, so real work the engine does between timers (a code-mode script's round trip to its worker) no longer eats seconds of test time and lets the 10 s code-mode hand-off beat a tool's own earlier timeout.
