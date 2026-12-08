---
'@conciv/app': patch
'@conciv/backend': patch
'@conciv/backend-defaults': patch
'@conciv/backend-plugin-api': patch
'@conciv/cli': patch
'@conciv/harness': patch
'@conciv/simulation': patch
'@conciv/try': patch
'@conciv/unplugin': patch
---

The CLI, `conciv-try` and the bundler plugin's dev server each make their own logger when they start and pass it down, instead of logging through evlog's one process-wide logger. The dev server reads its log level and redaction on each line, so a settings change applies at once without setting evlog up again. A line logged after the engine stopped goes to the host the engine was started with. Terminal output is unchanged.
