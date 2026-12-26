---
'@conciv/home': patch
'@conciv/protocol': patch
'@conciv/backend-plugin-api': patch
'@conciv/harness': patch
'@conciv/backend-app-api': patch
'@conciv/backend-defaults': patch
'@conciv/backend-test-utils': patch
'@conciv/cli': patch
'@conciv/errors': patch
'@conciv/serve': patch
'@conciv/skills': patch
---

Run serveHono in an Effect scope that closes the server on exit. Return Effects from the npm package helpers. Report rejected engine operations through the Effect error channel with their original cause and the failed step.

Use typed failures for plugin setup, session hooks, jobs and event subscription cleanup. Serialize browser grants and revocations, and return Effects from harness model and login lookups.

Compose Drizzle queries, chat turns, plugin resolution and native harness histories in Effect. Engine shutdown releases workers, sockets and watchers, including resources acquired during a failed start. WebSocket routes now take the engine runtime that owns their streams.

Update the debugging guide to show when chat event subscriptions start and how they release their listeners.

The `sessions.delete` RPC declares `SESSION_DELETE_FAILED` when the engine cannot mark the session as deleted and `SESSION_CLEANUP_FAILED` when deletion succeeded but cleanup was incomplete. The latter names the failed cleanup steps.

Record the bundled Effect platform dependencies in the CLI and backend test utilities, and the bundled evlog version in the backend test utilities.
