# @internal/test-utils

Private, never published: the fake engine (`createFakeEngine()`), its scripted model (`FakeLLM`) and the story
connection helpers. The fake engine implements the real rpc contract from `@conciv/protocol` over an in-memory link
and answers like the real engine. It depends on no app, kit or defaults package, so any of them can use it in its
tests and stories.

`drop()` ends every open link as a lost socket does. A stream it ends reopens once `recover()` (or `reconnect()`) brings
the engine back, as the real connection's retry reopens it, so a live query (`settings.changes`, `logs.level`) keeps
following the engine. `chat.*` streams do not reopen: the real link resumes them from `lastEventId`, which the fake
does not replay, so reopening one would start or replay a run.
