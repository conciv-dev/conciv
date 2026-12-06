---
'@conciv/backend-app-api': patch
'@conciv/backend-plugin-api': patch
'@conciv/backend-test-utils': patch
'@conciv/client': patch
'@conciv/types': patch
'@conciv/protocol': patch
'@conciv/skills': patch
'@conciv/backend-defaults': patch
---

An outside agent's call is admitted once: a hub call with a tab needs that tab open and asks the user's Allow to act in it; with no tab it runs in the agent's own session when its session id came with it, else outside any tab. A background job is delivered by its owner: one a hub agent started is returned to that agent's `wait_jobs` and never posted in the chat (`ctx.job.deliver`); the owner is the agent in its own session when it forwards a session id (two Claude Code sessions in one tab each read only their own jobs; `Tool.Context.clientSession`, `caller.clientSession`). The agent still reads its jobs with `wait_jobs` after the user closed the tab (`list_tabs` with that tab answers it with `state: 'closed'`; acts there are still refused as not open), and a finished job its agent leaves unread is dropped after 10 minutes. One tool that cannot be offered (an invalid definition, an unreadable schema, a name the sandbox cannot bind) is left out of the tool list on its own, told to the agent by `discover_tools` and by a call of its name, and logged once with its declared error; every other tool still lists and runs. The in-chat `execute_typescript` refuses a `tab` other than its own session with `ai.TAB_NOT_YOURS` instead of ignoring it. Direct tools over MCP take `{tab?, input}`. The test utilities' `Outside` takes `{waitJob: true}` to follow a handed-off job to its result. The guide `conciv init` writes and the conciv skill name the `conciv` MCP tools first and keep the CLI as the fallback.
