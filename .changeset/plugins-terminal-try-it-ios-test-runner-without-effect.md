---
'@conciv/plugin-try-it': patch
'@conciv/plugin-ios': patch
'@conciv/plugin-test-runner': patch
'@conciv/app': patch
---

The terminal, try-it, iOS and test-runner plugins run their browser parts without Effect: plain async loops and timers that end with the plugin's abort signal, with the same retries and timings as before.
