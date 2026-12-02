# frontend-defaults/src/agent

## Purpose

`UiAgentHost` gives each widget mount its own UI agent: the registry every kit component joins, the agent that reads
and drives them (`createAgent`), and the history of their changes (`createHistory`). It wraps the plugin host in
`runtime/plugin/root.tsx`, so the shell's own components and every plugin's views are in the registry; each plugin
area marks its components with the plugin id (`AgentOwnerScope` in `frontend-app-api`'s `PluginArea`).

## Where calls come from

The engine's `agent_snapshot`, `agent_act`, `agent_query` and `agent_history` tools (chat, MCP, the hub, the `conciv`
CLI) send a `call` event of the `UiAgent` rpc (`@conciv/protocol/ui-agent`) over the widget's own engine socket. The
event reaches every widget on the engine, so the host answers only a call whose `tabId` is its own browser tab (the
one the shell registers for the session it shows) and replies with `result`. A `cancel` event aborts that call.

## Invariants

- Before an act's step runs, the agent asks the engine with `allow`; the engine decides, with its permission cards.
- Every settled change goes to the engine with `changed`; a change an act made carries that act's `callId`, so the
  engine does not tell the calling session what it already knows.
- Acts and history operations run one at a time, so a change and an `allow` belong to the call that runs.
- Each act, query, change and history operation is logged with evlog, `action: 'agent'`; secret values are logged as
  `[redacted]`.
