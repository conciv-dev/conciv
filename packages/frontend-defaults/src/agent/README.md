# frontend-defaults/src/agent

## Purpose

`UiAgentHost` gives each widget mount its own UI agent: the registry every kit component joins, the agent that reads
and drives them (`createAgent`), and the history of their changes (`createHistory`). It wraps the plugin host in
`PluginRoot` (`runtime/plugin/root.tsx`), above the plugin host's `useDialog`, so the shell's own components, every
plugin's views and the dialogs a plugin opens (rendered under the plugin host's owner) are in the registry. Each plugin
area marks its components with the plugin id (`AgentOwnerScope` in `frontend-app-api`'s `PluginArea`).

`UiAgentTab`, in `PluginAttachment`, connects the host to the engine for the widget's own browser tab, which the
attachment creates.

## Where calls come from

The engine's `agent_snapshot`, `agent_act`, `agent_query` and `agent_history` tools (chat, MCP, the hub, the `conciv`
CLI) are in-tab tools: the engine places each call as it places every in-tab tool (the `tabId` the call names, else
the call's own browser tab, else the visible tab focused last, whatever session the page shows) and sends a `call`
event of the `UiAgent` rpc (`@conciv/protocol/ui-agent`) over the widget's own engine socket. The event reaches every
widget on the engine, so the host answers only a call whose `tabId` is its own browser tab and replies with `result`.
A `cancel` event aborts that call.

## Invariants

- Before an act's step runs, the agent asks the engine with `allow`; the engine decides, with its permission cards. Its
  answer is `yes`, `no` by the person (`false`, so the kit says ui-sdk's "The person said no" for a marked step), `no`
  by the app (thrown as ui-sdk's "The app refused …"), or `failed` with a message (the engine's timeout in ui-sdk's "No
  answer to …" wording, a cancelled call, nobody to ask in "Needs a person", or an engine error), which is thrown and
  never reads as a no. A transport failure is thrown the same way.
- A call always sends its `result`, a cancelled one included: an act stopped mid-way returns the steps it completed
  and the cancelled step, and the engine gives that to the model on the next turn.
- The permission cards (`PendingApprovals`, the trace's permission block, the fallback card's approval row) are
  `data-agent-hidden`, so no agent can answer an ask. Send, the starter prompts and the wrapper around the composer's
  editor carry `data-agent-confirm="Sends this message as you"`, which ui-sdk reads from ancestors. A press on Send or
  on a starter sends, so their mark covers every step on them. Typing does not, so the editor's wrapper carries
  `data-agent-confirm-on="submit"`: the editor's `submit` asks the person, and `setValue`, `clear` and its trigger
  menus (which only fill the draft) do not. The sentence says what the step causes, so it guards the step that
  causes it; a step the person never sees before it happens is the one to ask about, and a draft they can read and
  clear is not.
- History is ui-sdk's, except what it hears: it listens through the widget's `tracked` registry, which drops a change on a
  component inside `data-agent-hidden` and a change on the widget's own composer, so neither is recorded or undone, as
  neither reaches any agent. History calls carry `own`, the calling session's own call ids; the host knows which
  call made each agent entry from the changes it hears (each carries its `callId`) and keeps that map itself. It
  refuses, never trims: `seek` past another session's agent change, `undoSource` when any undoable entry of that
  source is another session's agent change, and `clear` when any entry is, each fail with a `toolErrors.HISTORY_*`
  error and change nothing. `entries` lists every entry and marks another session's agent changes
  `otherSession: true`.
- A change's `value` or `previous` that is `undefined` is left out, so it reads as ui-sdk shows it, never as `null`.
- Every settled change goes to the engine with `changed`; a change an act made carries that act's `callId`, so the
  engine does not tell the calling session what it already knows.
- An act's, a query's and a history operation's `callId` stamps every change it makes and every `allow` it asks; the
  host maps that `callId` back to the engine's request. A query with `closed: true` opens each closed tab or section
  through `allow` to read it, then closes it again.
- The widget's own composer stays in the registry (a snapshot lists it, an act can set or clear it), but what is typed
  in it is not a change: `isOwnComposer` drops it before the engine, the history and the log hear it. The composer
  marks its element with `useOwnComposer`; removing the `isOwnComposer` check turns the changes back on.
- Attribution is per send. When the engine allows a step on the own composer (the composer, its Send control or a
  starter prompt, all marked `useOwnComposer` and `data-agent-confirm`), that step's call is marked as sending until
  the act's next step is asked or the act ends; `useAgentSending()` reads it. The composer's submit records the draft
  it sent while that mark holds, and the pane's send (`pane/chat-pane.tsx` `createSendOrRunCommand`) attributes only
  that draft; a starter press reads the mark directly. A message sent so carries `{conciv: {origin: 'ui-agent'}}`
  (`UiAgentOriginMetadataSchema`); the thread draws it as a normal prompt row with a "Sent by the agent" label, and the
  engine treats it as typed, so it can title the session. A person's send while a later step waits for approval is
  theirs.
- Each act, query, change and history operation is logged with evlog, `action: 'agent'`; secret values are logged as
  `[redacted]`.
