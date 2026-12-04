---
'@conciv/backend-defaults': patch
'@conciv/ui-kit-chat': patch
'@conciv/harness': patch
'@conciv/types': patch
'@conciv/client': patch
'@conciv/simulation': patch
'@conciv/cli': patch
---

TanStack AI moves to 1.11 (`@tanstack/ai` 1.11.0, `ai-sandbox` 1.7.0, `ai-client` 1.4.0, `ai-persistence` 1.2.0, `ai-code-mode` 1.2.0, `ai-solid` 1.3.0, the Claude Code, Codex, opencode and ACP adapters, `ai-mcp` 1.3.3). The `sandbox.status` activity row that TanStack now sends at the start of every turn is dropped by the engine, so it is never sent, stored or drawn. The chat makes no turn for any other activity row, such as the `sandbox.approval` row the opencode adapter sends when opencode asks, so the thread looks as it did.
