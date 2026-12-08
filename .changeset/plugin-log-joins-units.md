---
'@conciv/backend-plugin-api': patch
'@conciv/backend-defaults': patch
---

A promise plugin logs with `ctx.log` (`trace`, `debug`, `info`, `warn`, `error`, `fatal`, a sentence and its fields): a line logged while the plugin handles an event, a tool call or an rpc call is an entry of that work's log unit, any other line is its own row. The promise plugin API's rpc `events.on` handles each event in its own unit named `<plugin id>.<event type>`. A row query no longer opens a log unit of its own: it joins the open unit or runs with none. An rpc call's log event stays open until a streamed body ends. A logged error's other failures are stored as `error.suppressed`. An engine that is stopping no longer wakes a session for its queued input; the input waits for the next start.
