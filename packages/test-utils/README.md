# @internal/test-utils

Private, never published: the fake engine (`createFakeEngine()`), its scripted model (`FakeLLM`) and the story
connection helpers. The fake engine implements the real rpc contract from `@conciv/protocol` over an in-memory link
and answers like the real engine. It depends on no app, kit or defaults package, so any of them can use it in its
tests and stories.

`drop()` ends every open link as a lost socket does, and `revokeBrowsers()` as a revoked one. A stream either ends
reopens once the engine is back (`recover()`, `reconnect()`) and the browser is trusted again, as the real connection's
retry reopens it after the socket opens and, after a revoke, once its trust is `trusted` again, so a live query (`settings.changes`, `logs.level`) keeps
following the engine. `chat.*` streams do not reopen: the real link resumes them from `lastEventId`, which the fake
does not replay, so reopening one would start or replay a run.
