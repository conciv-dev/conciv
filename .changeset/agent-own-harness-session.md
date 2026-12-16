---
'@conciv/backend-defaults': patch
'@conciv/cli': patch
'@conciv/client': patch
'@conciv/harness': patch
'@conciv/types': patch
---

Each outside agent runs in its own conciv session. `conciv mcp serve` sends a harness session id on every call it forwards: the one the call's `_meta` carries (Codex's `x-codex-turn-metadata.session_id`, opencode's `ai.opencode/sessionID`), else the agent's session env variable (`CLAUDE_CODE_SESSION_ID`), else one id the hub process makes at start-up, so Codex and opencode no longer share one anonymous session. A harness init's `hub` gains `sessionMeta`, the reader of a call's `_meta`; Codex declares `sessionEnv: 'CODEX_THREAD_ID'` and opencode `sessionEnv: 'OPENCODE_SESSION_ID'`. `conciv tools` run inside an agent (its shell env variable set, no `CONCIV_SESSION_ID`) calls as that agent from outside and sends its session id, so it runs in the agent's own session; a plain terminal is unchanged. `makeRpcClient` takes a `context`, the default oRPC client context of every call, and sends each call's context as headers through the same `callHeaders` the widget uses; `RpcClientContext` gains `concivOrigin`, `concivClient` and `concivHarnessSessionId`. The header that carries an agent's own session id is renamed from `x-conciv-claude-session-id` to `x-conciv-harness-session-id` (`CONCIV_HARNESS_SESSION_HEADER`), since every agent sends one.
