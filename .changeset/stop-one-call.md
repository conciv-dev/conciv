---
'@conciv/protocol': minor
'@conciv/types': minor
'@conciv/backend-app-api': minor
'@conciv/backend-plugin-api': minor
'@conciv/backend-defaults': minor
'@conciv/app': minor
---

Stop on the acting notice ends only the calls acting on that page. A tool call carries the run that owns it (`Tool.Context.runId`: the mirror id of an outside call, else the chat turn's run id), `tab.acting` publishes it, and the widget keeps the run ids of the calls acting on its tab per session and sends exactly those to `chat.stop`, so stopping an agent's page action no longer ends the session's reply or its other code-mode scripts. A plugin tool's `ToolContext` now carries `runId`, the run that owns the call.
