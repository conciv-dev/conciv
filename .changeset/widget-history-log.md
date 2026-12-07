---
'@conciv/app': patch
'@conciv/backend-defaults': patch
'@conciv/protocol': patch
---

The widget saves its navigation history as a log of changes. Each navigation sends only what changed, as a few commands, through `history.append`, and the engine appends them to the tab's log in a new table, `widget_history_command`. `history.read` answers the log, and the widget replays it to the stack it left. Now and then, and whenever it cannot be sure what the engine holds, the widget replaces the log with the whole stack. The engine refuses a tab's log past 1,000 commands, and the widget then replaces it.
