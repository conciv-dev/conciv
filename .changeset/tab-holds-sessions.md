---
'@conciv/protocol': patch
'@conciv/backend-app-api': patch
'@conciv/backend-defaults': patch
'@conciv/app': patch
---

A page holds every chat it shows, and switching chats no longer closes its tab. `BrowserTabOpen` carries `sessionIds`, every chat the page shows (one in the panel or pip, every pane in quick view, empty for a page with no chat), in place of `sessionId`. `tab.opened` and `tab.updated` carry the tab's `sessionIDs` and `tab.closed` carries `{tabId, connectionId}` only (durable version 3). The engine keeps the set in a `tab_sessions` join table in place of `tabs.session_id`; `tabs.open` and `tabs.state` drop a deleted session from the set instead of refusing the page, and `tabs.state` updates the set; a deleted session leaves every tab that held it, which stays open. The widget holds its tab for the life of the connection and sends a change of the shown chats with `tabs.state`, so an agent call in flight on the page survives a chat switch, and in quick view every pane's session lists the page, gets the page permissions and hears the page's changes.
