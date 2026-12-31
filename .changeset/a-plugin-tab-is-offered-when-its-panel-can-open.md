---
'@conciv/app': patch
---

A plugin's tab in the pane's status bar is offered once the panel it points at can open. The tab was listed as soon as the session had a region, while the panel waited for the shell to know its plugin set, so between the two a reader could click a tab and get a selected control over empty space. Both now read the same condition, and until it holds the status bar offers Chat.
