---
'@conciv/backend-defaults': patch
'@conciv/ui-kit-chat': patch
'@conciv/harness': patch
'@conciv/types': patch
'@conciv/client': patch
'@conciv/simulation': patch
'@conciv/cli': patch
---

TanStack AI moves to 1.11 (`@tanstack/ai` 1.11.0, `ai-sandbox` 1.7.0, `ai-client` 1.4.0, `ai-persistence` 1.2.0, `ai-code-mode` 1.2.0, `ai-solid` 1.3.0, the Claude Code, Codex, opencode and ACP adapters, `ai-mcp` 1.3.3). Activity rows are now kept: the engine stores each thread's activities in a new `chat_activities` table, so a turn's `sandbox.status` row comes back on a reload after its prompt. The chat makes no turn for an activity row, so the thread looks as it did. A compaction marker sits after the thread's last message that is not an activity row.
