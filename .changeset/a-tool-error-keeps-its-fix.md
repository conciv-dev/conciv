---
'@conciv/backend-defaults': patch
'@conciv/cli': patch
---

A plugin tool that fails with its own error reaches a calling agent as what it is: the engine builds `HANDLER_ERROR` with that error's `why` and `fix` instead of its own generic hint, and the CLI classifies a rejection by the engine error's status, so a 500 is `unexpected` and no longer tells the agent its arguments were wrong. A cli catalog failure of any status keeps its own message and `fix` in the envelope; the bug-report hint became the fallback rather than a replacement, so it still stands in for an `unexpected` failure that carries no `fix` of its own, catalog error or not.
