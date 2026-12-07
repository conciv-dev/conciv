# @internal/test-utils

Private, never published: the fake engine (`createFakeEngine()`), its scripted model (`FakeLLM`) and the story
connection helpers. The fake engine implements the real rpc contract from `@conciv/protocol` over an in-memory link
and answers like the real engine. It depends on no app, kit or defaults package, so any of them can use it in its
tests and stories.

`drop()` makes the engine unreachable until `recover()`, as a stopped dev server is to the real connection: streaming
calls wait for `recover()` and other calls fail with `engineUnreachable`. The auth calls answer the way the real
connection does once its `authTimeoutMs` runs out, only at once: `requestTrustWithCode` and `requestAuthCode` reject
with Effect's `TimeoutError`, and a trust check (`requestTrust`) on a connection that is not trusted yet resolves
`false` and moves its status to `unreachable`. On `recover()` a connection left `unreachable` checks its trust again,
as the real one does when its socket opens.
