---
'@conciv/protocol': minor
'@conciv/errors': minor
'@conciv/backend-app-api': minor
'@conciv/backend-plugin-api': minor
'@conciv/backend-defaults': minor
'@conciv/cli': minor
'@conciv/plugin-design': minor
'@conciv/app': minor
'@conciv/plugin-tanstack': patch
'@conciv/skills': patch
---

A browser tab is a page and carries no chat. `tabs.open` names no session and `tabs.list` lists every open page;
`tabs.sessions` is gone, and so is the `session_id` column of the `tabs` table. Page tools are offered to every chat
and to an outside agent while any page is open, with no ask, and a deny the user set on a chat still wins. Deleting a
chat leaves the page open, and switching chats in the widget no longer re-registers the page.
