---
'@conciv/backend-defaults': patch
'@conciv/types': patch
---

The in-page agent's tools (`agent_snapshot`, `agent_act`, `agent_query`, `agent_history`) act on the page the call names, else the call's own page, else the visible page focused last, whatever chat that page shows, and raise the page's acting notice like every other page tool. Page tools are allowed whenever the page they will act on can exist, so a chat turn sent from no page can still run a page tool that names its page. An outside agent's Always covers that one agent on that one page. A browser tab id is `tab_` and a real UUID (plus `.`-joined child UUIDs); an id of only hyphens is refused.
