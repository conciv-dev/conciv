---
'@conciv/protocol': minor
'@conciv/backend-app-api': minor
'@conciv/app': minor
---

A session acting on a page that is not showing it raises one notice there. The engine keeps the in-tab calls running on each page: a placed call enters that list for as long as it runs and leaves it on success, failure and interrupt alike, and `tabs.acting({tabId})` streams one entry per session acting on that page (`{sessionId, client}`). The widget reads that list, so the notice is right when it mounts in the middle of a call and goes when the engine restarts. It names the agent ("Claude Code is acting on this page") with Open, which shows that session, and Stop, which stops it. The notice shows while the page is not showing that session, and the launcher raises the alert while the panel is closed, until the call ends. `chat.stop` takes `runIds` as optional: without them it stops the session's run and cancels its code-mode jobs.
