---
'@conciv/backend-test-utils': patch
---

An outside agent holds one MCP connection instead of opening a new one per tool call. `engine.outside(...)` built a
fresh `Client`, connected it, made the call and closed it again for every `execute`, `call`, `discover`, `wait`,
`tabs` and `describe`, so a single tool call cost three POSTs to `/api/mcp` — `initialize`, the `initialized`
notification, and the call itself — and the engine rebuilds its whole tool catalog on each of those, before it has
even read the request body. Two thirds of every call was a handshake for a catalog the handshake never used.

The agent now connects lazily and keeps that client for its lifetime, and the harness engine hands back the same
agent for the same `{client, tab, session}` instead of a new one per command, so the reconnect cost is paid once per
engine rather than once per call. A failed connect is not cached, so the next call tries again. The clients are
closed with the engine, beside the drive connection and the project directory.

The e2e suites that drive an engine from outside were paying this on every step. Over the ten tests of
`packages/plugins/design-experimental/test/e2e/pricing-journeys.e2e.test.ts`, which make between one and four calls
each, it is the difference between 27–51 s a test and 3.3–9.9 s a test.
