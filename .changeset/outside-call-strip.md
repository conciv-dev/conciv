---
'@conciv/app': patch
'@conciv/client': patch
'@conciv/types': patch
'@conciv/backend-defaults': patch
'@conciv/frontend-plugin-api': patch
---

An outside agent's call no longer runs as the panel's own run. The engine sends a `conciv.outside-call` event when the call starts and ends (its agent, its run id, and how it ended), and `chat.stop` with the call's run id stops that call only. The panel shows the call in a strip above the composer (the agent, its step, a timer and its own Stop), the composer stays free, and no reply is announced for it. Plugins read it as `SessionRun.outside()`. The page plugin's agent effect now lasts the whole outside call, one steady glow and cursor, instead of fading between its actions.
