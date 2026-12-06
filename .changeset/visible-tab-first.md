---
'@conciv/backend-defaults': patch
'@conciv/protocol': patch
'@conciv/cli': patch
'@conciv/plugin-tanstack': patch
---

A page call with no tab id goes to the visible tab the user focused last, then the tab focused last, then the first. The engine's tab list puts that tab first, and every caller takes it; a hidden tab focused last no longer serves calls while the user looks at another one. The page, TanStack and outside-agent texts say so, and tell the agent to pass a tab id from `browser_tabs.list` (each tab with `id` and `visible`) when the user means another tab.
