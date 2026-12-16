---
'@conciv/protocol': minor
'@conciv/backend-app-api': minor
'@conciv/app': minor
---

A session acting on a page that is not showing it raises one notice there. An in-tab tool call publishes the ephemeral `tab.acting` event (`{tabId, sessionID, origin, client, phase}`) when it is placed in a tab and when it ends, success, failure or interrupt. The widget names the agent ("Claude Code is acting on this page") with Open, which shows that session, and Stop, which stops it. The notice shows while the page is not showing that session, and the launcher raises the alert while the panel is closed, until the call ends. `chat.stop` takes `runIds` as optional: without them it stops the session's run and cancels its code-mode jobs.
