---
'@conciv/app': patch
'@conciv/backend-app-api': patch
'@conciv/backend-defaults': patch
'@conciv/backend-plugin-api': patch
'@conciv/client': patch
'@conciv/harness': patch
'@conciv/plugin-ios': patch
'@conciv/plugin-whiteboard': patch
'@conciv/protocol': patch
'@conciv/skills': patch
'@conciv/types': patch
'@conciv/ui-kit-chat': patch
---

Every permission ask is saved in the thread as TanStack's `sandbox.approval` row, and the chat reads asks and answers from those rows: a reload shows what is still waiting and how each call was answered, and an allowed call reads `allowed` or `allowed always`. A plugin tool asks through its own call (`tool.permission.assert`), and a CLI's ask names the tool call it is for, so the answer lands on that call. An ask that ends unanswered (its run stopped, or the engine restarted) reads cancelled. Claude Code now waits past 5 minutes for an answer. The `approval-requested` and `approval-settled` chat events and hydrate's `pendingApprovals` are gone.
