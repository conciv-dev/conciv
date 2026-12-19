---
'@conciv/protocol': minor
'@conciv/backend-defaults': minor
'@conciv/client': minor
'@conciv/app': minor
---

The widget no longer keeps an active session of its own. The session it acts on is the one its route names — the panel's session, the pop-out's, or the quick terminal's focused pane — and it is nothing when the route names none, so the session header on every call, the chat kept alive for a closed panel, the launcher's working state and a plugin's attached session all read that one fact instead of the last session the widget happened to be on. The launcher reads its working state from the live chat rather than a `sessions.get` poll. `chat.permissionDecision` now names the session the ask belongs to in its input, as `chat.uiReply` does, so answering a permission card never depends on which chat the widget is showing.
