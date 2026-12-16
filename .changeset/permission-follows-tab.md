---
'@conciv/backend-defaults': patch
---

Permission follows the browser tab: a call whose `browserTabId` names an open tab may use every tool that runs in a tab, whatever the session's own rules deny, so an agent acting on a page from another session (or a chat whose page switched to another chat) still reaches that page's tools.
