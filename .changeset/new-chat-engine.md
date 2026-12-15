---
'@conciv/backend-defaults': patch
'@conciv/backend-app-api': patch
'@conciv/backend-plugin-api': patch
---

The engine makes a widget session on its first message, not before: `sessions.resolve` answers `NOT_FOUND` for an id it does not have instead of creating it, the startup sweep of empty sessions is gone, and a harness picked before the first message makes the session with its New session divider. `chat.send` takes the picked `model` and `effort` and writes them to the session before the turn reads them (a first send makes the session with them; an unknown model or unsupported effort fails the send), and `sessions.effort` is gone. A browser tab opens with no session (a page with no chat yet), or on a session whose first message is not sent yet; `tabs.list` with no `sessionId` lists the tabs that have no session, and `list_tabs` lists such a page with its href, title and state and no session fields. A page that shows a new chat not sent yet is listed the same way with the session id as its `tab`, so the agent can act in it: a tool call from outside the widget runs on a session with no row yet when a tab is open on it. `Session.Service.get` takes `{includeDeleted: true}`, and a deleted session's `SessionInfo` carries `time.deleted`.
