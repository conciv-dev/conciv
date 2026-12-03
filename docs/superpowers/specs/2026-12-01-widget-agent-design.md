# Widget agent: ui-sdk's agent layer on our kit

Status: design, 2026-12-01. Replaces the closed PR #1306 and its spec (`docs/specs/widget-agent-actions.md` on the
branch `feat/kit-agent-actions`); nothing from that branch's code is carried over.

Reference: ui-sdk (`github.com/vercel-labs/ui`, cloned at `_ref/vercel-ui`, HEAD `941398e`). The agent layer is
`packages/core/src/page/`: `observe/registry.ts` (797 lines), `observe/marks.ts` (145), `observe/observe.ts` (64),
`agent/agent.ts` (4031), `agent/guard.ts` (12), `history/history.ts` (364), `history/stage.ts` (113). Its docs are
`apps/docs/content/docs/agents/connect-an-agent/*` (`reference.mdx` is the contract this design ports).

## As built (2026-12-02, PR #1317)

This section overrides the sections below wherever they differ. The design was written before the build; the names
and shapes here are what shipped.

### Names

| Planned (sections 1-3, 8, Decided)                             | Shipped                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `defineAgent({machine, actions})` + `useAgent({agent, props})` | one hook, `useMachine({machine, props, agent?})` (`ui-kit-system/src/agent/use-machine.ts`). It starts the zag machine, registers it, holds its controlled keys and stamps agent calls. There is no `defineAgent` and no `useAgent`.                                                                                                                                                                                                                                                                                                                                                         |
| per-component definition object                                | the optional `agent` key, ui-sdk's six fields only: `{actions?, closed?, items?, reveals?, shown?, secret?}`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| zag anatomy names reach the agent                              | `agent/primitives.ts` maps zag's names to ui-sdk's (`radio-group` to `radio`, `segment-group` to `segmented-control`, `tags-input` to `token-input`, `pin-input` to `otp-input`, `splitter` to `resizable`, `checkbox-group` to `checkbox`), each component's actions to ui-sdk's verbs, and the keys a component holds where zag's callback names differ (splitter `layout`, held as zag's `size` through `onResize`/`onResizeEnd`; combobox `query`, held as zag's `inputValue` through `onInputValueChange`; password `visible`). `agent/reasons.ts` maps zag events to ui-sdk's reasons. |
| `buttonAgent`, `inputAgent` exports                            | `@conciv/ui-kit-system/agent` exports `useMachine`, `createAgent`, `createRegistry`, `createHistory`, `AgentRegistryProvider`, `AgentOwnerScope`, `button`, and the types `ActResult`, `AgentComponent`, `AgentStep`, `HistoryEntry`, `ObservedChange`.                                                                                                                                                                                                                                                                                                                                      |
| new kit machines                                               | `machines/button`, `machines/input` (TextField), `machines/textarea` (reports ui-sdk's `textarea`), `machines/password-field` (secret; setValue, clear, setVisible, toggleVisible), `machines/checkbox-group` (setValue, setAll; closed: true).                                                                                                                                                                                                                                                                                                                                              |
| programmatic statement                                         | an app's own change to a controlled component reaches the registry with source `programmatic`, as ui-sdk's.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

A plugin that is not built-in draws only through `ctx.ui` and does not import `@conciv/ui-kit*`
(`check-plugin-ui-kit`); the whiteboard pin stays a plain button, out of the agent's reach.

### Deliberate deviations from ui-sdk

Each is a choice, not an oversight; review against ui-sdk should not flag it.

1. A change callback that throws during an agent's step fails the step with the catalog error `ACT_CALLBACK_THREW`
   (`@conciv/errors`), not the bare thrown message, through `Registry.fail`. Tool errors reach the agent as catalog
   JSON everywhere.
2. Modal inertness: zag hides content outside a modal with `aria-hidden` plus `data-aria-hidden`. That attribute is
   not read as hidden (`agent.ts`, the `:not([data-aria-hidden])` check). An element is inert when it is under `[inert]`
   or behind a shown `aria-modal="true"` element that is not its own (`isBehindModal`), which gives ui-sdk's behaviour
   on zag's markup.
3. History compares a step's before and after values with `sameValue` and then `JSON.stringify`, so a list or object
   value that is equal in content counts as unchanged. This is ui-sdk's own comparison (`history/history.ts:71`), not a
   deviation; it is listed here only because earlier reviews took it for one.
4. Input tracking (`agent/modality.ts`) is ui-sdk's module-level modality, installed once per document instead of once
   per page, so the widget's Picture-in-Picture window is tracked too. It reads each event's real target with
   `composedPath()[0]` at dispatch, because the widget lives in a shadow root. Its module state is the one approved
   exception to `conciv/no-module-state`, disabled per declaration line.
5. The tool trace inside a reply sits in its own agent registry (`ui-kit-chat styled/trace/trace.tsx`), so the agent
   cannot reach the rows that quote its own calls. ui-sdk has one registry per page and no such rows.
6. Every step on a `data-agent-confirm` region asks the person, and a step that names a `data-agent-hidden` component is
   told to ask the person (`permissions.mdx:95`), as ui-sdk. History lives in memory only and is lost on reload, as
   ui-sdk.

### Engine side

- `agent_snapshot`, `agent_act`, `agent_query`, `agent_history` are the engine's tools (backend-defaults
  `core/tool/plugin/ui-agent.ts`). `seek` and `undoSource` return the changes they could not restore, and a query with
  `closed: true` that opens tabs counts those as changes (`reference.mdx:193`).
- A tool call's origin is `'hub' | 'mcp' | 'chat'` (`Tool.Origin`). The chat agent hears changes made by hub and MCP
  callers (the conciv CLI, outside agents), never its own.
- A message the agent sends through the composer carries `metadata.conciv.origin: 'ui-agent'`
  (`UiAgentOriginMetadataSchema`), and the thread labels it "Sent by the agent".
- A stopped code-mode child reports tanstack-ai's `ToolResultOutcome` `'cancelled'`.

## Intent

Every agent can read the widget's own controls and use them the way a person does: Claude in the chat, an outside
agent over MCP, the hub, and the `conciv` CLI. It lists what is on screen, sends steps ("set Region to North America,
press Save"), finds choices, hears what changed and who changed it, and can go back through the changes. A kit
component says what an agent may do with it in one line, and nothing else is written per component: no tool, no
schema, no wrapper.

ui-sdk already does exactly this for its own components. We port that layer, its structure, its behaviour and its
wording, onto our kit, whose components are zag machines.

## Goals

- `defineAgent({machine, actions})` in a kit file is the whole per-component cost. The machine it returns registers
  itself, reports its changes and who caused them, and exposes its listed actions.
- The four things ui-sdk's agent layer does, ported: `snapshot()`, `act({steps})`, `query(...)`, `subscribe(listener)`;
  plus `createHistory` (entries, seek, undo by source). `stageChanges` is not ported: no package needs it yet.
- Every agent reaches them through engine tools: `agent_snapshot`, `agent_act`, `agent_query`, `agent_history`.
- Action names are typed against the component's zag api: a name that is not a method of the api does not compile.
- Everything the layer does is logged through evlog and lands in the engine's log store.

## Non-goals

- ui-sdk's components themselves. We keep our kit, Ark and zag; we port only `page/`.
- `@ui-sdk/solid` or any `@ui-sdk/*` package as a dependency: the Solid adapter needs `solid-js ^2`
  (`packages/solid/package.json`), and its agent layer only sees `definePrimitive` instances.
- The host page's own DOM. The registry holds the widget's kit components. (The page plugin keeps its page tools.)
- WebMCP `registerTools` (`document.modelContext`). Our agents come through the engine.
- Dev-only `source` locations (`data-review-loc`).

## Anti-goals (what made #1306 unusable; each is refused in review)

- A home-made registry, snapshot or act. The registry, marks, agent, history and stage are ui-sdk's files, ported;
  their functions keep ui-sdk's names, order and wording.
- Hand-written per-component action wrappers or schemas (`agentAction(z.tuple(...), ...)`). An action is a name; the
  agent calls that method on the api, as ui-sdk calls `instance.api[action]`.
- Per-component change callbacks wired by hand (`onValueChange: (d) => { changed('value', ...) }`). Changes come from
  the machine, for every component, in one place.
- A design that does not say how an agent reaches it. The path from the CLI, MCP, hub and chat to the widget is part of
  this design (below), not a later layer.
- Module-level state (`conciv/no-module-state`), raw `createSignal`/`createEffect`, comments, casts.

## Constraints

- Solid 1.9, Ark UI 5.40, zag 1.47.0 (the version Ark pins). Only `ui-kit-system` may import Ark or zag
  (`.oxlintrc.json` `no-restricted-imports`).
- No module state: ui-sdk keeps the registry in module maps (`registry.ts:97-129`) and a few singletons (`guard.ts`,
  `details.ts:294` `cause`, `watchers.ts:54-61`). Ours is owned per widget.
- Our state convention is our machines: a state union on `status`, `createXState()`, a pure
  `transitionX(state, event) -> {state, effects}`, `selectX(state)` readers, and an owner that holds `{state}` and runs
  the effects (`frontend-app-api/src/plugin/store-machine.ts` and its owner in `stores.ts`).
- Effect at the engine and socket edges; the ported core stays plain functions, as it is in ui-sdk.
- Tests as AGENTS.md "Testing" says: browser-mode e2e in the package whose code it is, real engine through
  `@conciv/backend-test-utils`, no mocks.

## Approaches considered

1. **Use `@ui-sdk/solid` and `@ui-sdk/core` from npm.** Zero ported code, but it needs Solid 2 for the whole repo, and
   it only sees ui-sdk's own components, not our Ark/zag kit. Rejected.
2. **A registry of our own beside Ark, components wired by hand** (#1306). Rejected: not ui-sdk's behaviour or
   wording, per-component wrappers, and no path to agents.
3. **Port ui-sdk's `page/` layer; feed its kernel hooks from zag** (chosen). ui-sdk's registry hears components only
   through four kernel hooks (`kernel/watchers.ts`): `add(instance, parts, definition, options)`, `change(id, key,
   value, details, previous)`, `commit(id, key, value, details)`, `cancel(id, key, source)`. Everything above those
   hooks is plain functions that port with their structure, names and wording, edited only where they read ui-sdk's
   own shapes (section 3, "Shape edits"). Below them, zag gives us each hook (next section).

For the transport, the page plugin's `operate` channel was considered and rejected: the widget is not a page tab
operation; it has its own engine connection, which drive mode already uses to answer the engine.

## The design

### 1. A component declares what an agent may do

```ts
import * as select from '@zag-js/select'

const agent = defineAgent({
  machine: select.machine,
  connect: select.connect,
  actions: ['setOpen', 'setValue', 'clearValue'],
  closed: true,
})

function Root(props: SelectRootProps) {
  const api = useAgent({agent, props})
  return <Ark.RootProvider value={api}>{props.children}</Ark.RootProvider>
}
```

- `defineAgent(definition)` runs once at module level in the component's file, as ui-sdk's `definePrimitive` does.
  It takes ui-sdk's `agent` key (`kernel/primitive.ts:125-142`): `actions`, `closed`, `items`, `reveals`, `shown`,
  `secret`, ui-sdk's `controlled` / `commits`, plus zag's `machine` and `connect`. It is a constant (zag's own
  module-level machine and connect, literal names); nothing in it changes at run time, so it is not module state.
- Every argument is one object (`defineAgent({...})`, `useAgent({...})`).
- `useAgent({agent, props})` is everything a component does at run time, and it returns the api for Ark's
  `RootProvider`:
  1. makes the machine's id and props the way Ark's `useX` hook does (`createUniqueId`, `dir` from Ark's locale
     context, `getRootNode` from its environment context, the field's ids and flags from its field context; Ark
     `dist/chunk/FG6NPOM6.js:59, 199-201`), splits machine props from the rest with the component's own key list
     (Ark does this per component with `createSplitProps` and `splitPresenceProps`, `FG6NPOM6.js:223-224`, and does
     not export the lists, so each `defineAgent` carries its `props` list: zag's own `select.props`), passes each
     `controlled` key as a controlled prop held by the held machine (section 2), and starts the machine (the
     definition's machine with its focus actions and effects wrapped, section 2) with `useMachine`;
  2. builds the api as Ark does, `createMemo(() => connect(service, normalizeProps))` (Ark `FG6NPOM6.js:217-218`;
     `RootProvider` takes that accessor and reads it on every access), over the service with one change: its `send`
     stamps `{source: 'agent', callId}` on the event while the widget's agent is running one of this component's
     actions. The agent sets that synchronously around `api()[action](...args)`, as ui-sdk's
     `withSource('agent', run)` does (`kernel/details.ts:330-341`); the stamp goes on at `send` time, before zag
     queues the transition in its microtask (`machine.mjs:206-229`), so the transition still carries it, and the
     wrapped `send` queues its own microtask after zag's to end the window. `connect` reads `send` from the service it
     is given (`select.connect.mjs:24`), so the stamp reaches every api method. The window is per component, owned by
     `useAgent`, not module state;
  3. registers the component in the widget's registry (found in context) under the machine's id, with the definition,
     the api and its parts (read under the environment context's root node), and removes it on `onCleanup`; with no
     registry in context (storybook, a kit used elsewhere) it registers nothing. This is ui-sdk's `watchWhileKept`
     (`kernel/watchers.ts`) for our kit.
- Typing: `defineAgent` infers `Api` from `connect`'s return type, and `actions` is
  `readonly MethodName<Api>[]` (the api's keys whose values are functions), so a typo, or a name that is not a
  method (`open` is a boolean), fails to compile in the definition.
- Ark does not expose a component's machine: each `useX` hook keeps `service` local and returns only
  `createMemo(() => x.connect(service, normalizeProps))` (all of `@ark-ui/solid@5.40.0`'s hooks; Menu alone also
  returns the service), and `useXContext()` gives the same api. So the kit starts the machine itself and hands Ark the
  api through `RootProvider`.
- No kit component owns its machine today: `ui-kit-system` has no `useMachine` call. Most render Ark's `X.Root`; the
  few on `RootProvider` (color-picker, pin-input, tooltip, anchored-listbox, virtual-json-tree) still get their api
  from Ark's `useX` hook (`pin-input.tsx:25`, `anchored-listbox.tsx:45`, `tooltip.tsx:153`), which hides the machine
  too. So this PR moves about 26 kit components onto `useAgent`, and adds `@zag-js/solid` and each
  `@zag-js/<component>` as direct `ui-kit-system` dependencies (exact 1.47.0, the version Ark 5.40 pins for all).
- Plain buttons and inputs: ui-sdk's Button and Input are ordinary primitives, defined like Select
  (`components/button/button.ts:153`, `components/input/input.ts:164-183` and textarea `:237-315`, agent key
  `{actions: ["setValue", "clear"]}`), and its Solid adapter uses them through the same `usePrimitive`. zag ships no
  button or input machine (none in `@zag-js/*@1.47.0`), so the kit writes two with zag's own `createMachine`
  (`@zag-js/core`), each with its `connect`, ported from those ui-sdk files: **button** (context `disabled`,
  `pending`, `error`; api `press`, refused while disabled or pending; `getRootProps`) and **input** (context `value`
  as a bindable so it can be controlled, `disabled`; api `setValue`, `clear`; `getInputProps`; also used for
  textarea and for the TipTap editor, whose `setValue` writes into the editor). They live in
  `src/machines/button/` and `src/machines/input/`, split as zag splits a package (`*.machine.ts`, `*.connect.ts`,
  `*.anatomy.ts`, `*.props.ts`, `*.types.ts`), and go through `defineAgent` / `useAgent` like every other component.
  The kit's `Button`, `TextField` and `TextArea`, `ui-kit-chat`'s `createActionButton` (18 buttons) and its raw
  buttons and input, `frontend-defaults`' six raw buttons, the terminal's and whiteboard's buttons, and
  `ui-kit-tap`'s editor spread the api's props onto the element they already render: no markup or class change, so
  no styling change.
- Exports: a name is exported only when another package imports it. `ui-kit-system` gets one new path,
  `@conciv/ui-kit-system/agent`, with exactly: `defineAgent`, `useAgent`, `buttonAgent`, `inputAgent`,
  `AgentRegistryProvider`, `AgentOwnerScope`, `createRegistry`, `createAgent`, `createHistory`, `agentTools`, and the
  types `AgentComponent`, `AgentStep`, `ActResult`, `ObservedChange` (importers: `frontend-defaults`,
  `frontend-app-api`, `ui-kit-chat`, `ui-kit-tap`). `observe`, the machines and every helper stay
  internal; one is exported later only when a package needs it.

### 2. How the machine feeds ui-sdk's four hooks (read in `@zag-js/solid@1.47.0` `machine.mjs`, `bindable.mjs`)

| ui-sdk hook                                 | from zag                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `add` / remove                              | `useAgent({agent, props})` (section 1): added in the component, removed on `onCleanup`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `change(id, key, value, details, previous)` | `useAgent` runs every key in `controlled` (default `["open", "value", "checked"]`, the ones the component has) through zag's own controlled path: it passes the machine `value` / `open` / `checked` and its own `on<Key>Change`. In zag's controlled mode a request only calls `on<Key>Change` (`bindable.mjs` `set`; select's `isOpenControlled` guard, `select.machine.mjs:181-183`), and the value moves only when the prop does. `useAgent` holds each key's value in a small per-instance machine (`held-machine.ts`, our machine convention): events `requested {key, value, zagDetails, source}`, `canceled`, `propChanged {key, value}` (the app's own controlled prop moved); effect `report {key, value, previous, details}` only when the value that renders actually changed. So a refused value is never reported, and an app's own change to a controlled component is (source `programmatic`). |
| `details.source` / `reason`                 | inside `on<Key>Change`, `service.event.current()` is the event that caused it (`send` stores it before the transition, `machine.mjs:212-213`). An agent's call goes through the api `useAgent` built over a service whose `send` stamps `{source: 'agent', callId}` on the event while the agent runs the action, and queues its own microtask after zag's to close that window, so a later change with no event behind it (prop sync, `watch`, `CONTROLLED.*`) is not taken for the agent's. The person's source comes from input tracking (below). `callId` is the `act` call's id, which section 5 uses to keep an agent's own changes out of its session.                                                                                                                                                                                                                                                  |
| `commit`                                    | the component's own commit callback, per component: `onValueChangeEnd` (slider, angle-slider, color-picker), `onValueCommit` (number-input); other components commit as they change. The builder writes the table from each `*.machine.mjs`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `cancel`                                    | in `requested`, `useAgent` calls the app's change callback with zag's details (zag built them, `items` included) and ui-sdk's second argument `{reason, source, cancel}` (`kernel/details.ts`). `cancel()` sends `canceled`: the held value stays, the registry hears `cancel(id, key, source)`, and an agent's step fails with ui-sdk's "didn't take: it is still ..." (`agent.ts` L3223). A parent that controls the value and does not move its prop fails the same way.                                                                                                                                                                                                                                                                                                                                                                                                                                    |

The instance the registry holds is our adapter to ui-sdk's `PrimitiveInstance`: `id` (the machine scope id), `name`
(the zag anatomy name, `select`), `get()` (its state keys, read from the api), `api` (the zag api `useAgent`
built), and its parts. Only the state keys reach the registry: `defineAgent` takes ui-sdk's `controlled` list
(default ui-sdk's `["open", "value", "checked"]`, `registry.ts` `stateKeys`) and `commits`, and `useAgent`
reports only those keys (through the held machine), so zag's internal context (`highlightedValue`, `currentPlacement`, `selectedItemMap`) never
reaches a listener. What ui-sdk reads that zag has no counterpart for is absent, and ui-sdk's own fallback for a
primitive without it runs: `api.internal` hooks (`agent.ts` L181-195), a `PropSpec` for argument kinds (`valueFor`
checks nothing without one, as for a custom primitive), `state.pending`/`error`, `part.rank` (document order instead).

The agent's tag goes on the event when its `send` is called. ui-sdk's ambient `withSource` (`details.ts:333-341`)
cannot work here: zag runs the transition in a `queueMicrotask` (`machine.mjs:206-229`), after a synchronous scope
has ended.

Focus: zag popups move focus when they open, in actions (`setInitialFocus`) and in effects (dialog's `trapFocus`,
`dialog.machine.mjs:60, 163`). ui-sdk's `withoutFocus` relies on its own popup code. A step must not take focus from
the chat composer, so the machine wrapper wraps both `implementations.actions` and `implementations.effects` and skips
the focus ones for a transition whose event carries the agent's stamp. A modal dialog an agent opens stays modal, as
in ui-sdk: what is behind it is inert and listed as disabled, a step on it fails naming the dialog and its buttons
(`agent.ts` L1364, L2382), and the agent finishes or closes it in its next step.

Parts: ui-sdk reads labels, rows and sections from bound parts (`{slot, key, el}`). Ours come from zag's anatomy
(`select.anatomy`, parts `root, label, trigger, content, item, ...`) and the elements zag marks
(`data-scope="select" data-part="trigger"`, ids `select:<id>:trigger`, items `data-value`): `slot` is `data-part`,
`key` is `data-value`, `el` is the element, found through the machine's `scope.getRootNode()`.

Source: ui-sdk's `ChangeSource` is `mouse | touch | pen | keyboard | virtual | programmatic | agent`
(`kernel/details.ts:10`), resolved by `resolveSource` (`details.ts:301-316`) from the change's reason and the input
that caused it, which ui-sdk's input tracking reads (`kernel/modality.ts`, `sourceOf`: key events are `keyboard`,
pointer events their `pointerType`, a click with no press behind it `virtual`, an untrusted event `programmatic`,
otherwise the last press). Ported: `modality.ts` verbatim, its listeners installed and removed by the widget's owner
instead of module state, and `resolveSource` over it. An agent's change is `agent` (section 1, step 2); a change with
no input behind it is `programmatic`.

### 3. The ported files, file by file

All in `packages/ui-kit-system/src/agent/`. "Verbatim" means ui-sdk's functions with their names, order and messages;
the only edits are the ones listed, plus two our rules force everywhere: ui-sdk's casts (about 90 in `agent.ts`,
`as {...}`, `as Record<...>`) are rewritten as narrowing, and module-level collections become owner state or arrays.

| ui-sdk                               | ours                                  | edits                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------ | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `observe/registry.ts`                | `registry.ts` + `registry-machine.ts` | the module maps (`entries`, `byId`, `retired`, `offPage`, `placeOf`, `leftFrom`, `partsOf`, `optionsOf`, `canceled`, `uncommitted`, `count`, `listeners`) become the registry machine's state, owned by `createRegistry()`; each write site becomes an event (`added`, `retired`, `remembered`, `changed`, `committed`, `stepCommitted`); the readers (`labelOf`, `componentLabel`, `rowOf`, `rowElementOf`, `sectionsOf`, `shownParts`, `ownParts`, `stateKeys`, `setterOf`, `holdsSecret`, `guard`, `refresh`) stay verbatim and take the state. `install()` becomes the widget creating the registry.                                                                                                                                                     |
| `observe/marks.ts`                   | `marks.ts`                            | verbatim. `#dev` `checkMarks` becomes a dev-only evlog warning.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `observe/observe.ts`                 | `observe.ts`                          | verbatim, over the widget's registry.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `agent/agent.ts`                     | `agent.ts` + `agent-machine.ts`       | ui-sdk's `createAgent(options)` calls a module `install()` (L1124-1136); ours is `createAgent({registry, allow, timeout})`, the rest of its body kept; the module `textFields` `Set` (L394) becomes an array; its per-call state (`queue`, `scanned`, `shownInCall`, the reveal bookkeeping L2054-2068) becomes the agent machine; the module `WeakMap`/`WeakSet`s (`unfound`, `guessed`, `unanswered`, `allowing`) move onto the agent's owner. `agentTools` verbatim (the descriptions are model-facing text). `registerTools` not ported.                                                                                                                                                                                                                 |
| `agent/guard.ts`                     | field on the agent owner              | the guarded act history uses, held by the widget's agent, not a module map.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `history/history.ts`                 | `history.ts` + `history-machine.ts`   | `createHistory({agent, ...options})`; it imports the registry's module `entries` (L8), so ours takes the widget's registry through the agent; `entries`, `position`, `count`, `restoring` become the history machine.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `history/stage.ts`                   | not ported                            | `stageChanges` has no user yet; the tree has no `stage.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `foundation/text/accessible-name.ts` | `accessible-name.ts`                  | verbatim (218 lines).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `foundation/kernel/modality.ts`      | `modality.ts`                         | verbatim (283 lines); its module `installed`, `modality`, `lastPointer`, `keyTarget` state moves to the widget's owner, which adds and removes the listeners. `resolveSource` (`kernel/details.ts:301-316`) comes with it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| foundation helpers the layer imports | `support.ts`                          | ported: `foldText` (`text/match.ts`), `composedClosest`, `composedContains` (`platform/platform.ts`), `documentOrder`, `inDocumentOrder` (`kernel/order.ts`), `sameValue` (`kernel/store.ts`), `isDisabledElement` (`forms/form.ts`). Replaced, because they are ui-sdk kernel rather than helpers: `commitFrom` (`kernel/change.ts`, pulls in keep, option-names, details, watchers) becomes the zag `commit` row of section 2; `withSource`/`cause` becomes the agent's tagged `send`; `withoutFocus` becomes the focus rule of section 2; `partState` (runs ui-sdk slot definitions) becomes zag's part attributes (`data-state`, `data-disabled`); `fieldOf` (module `roots`, `[data-slot="field"]`) becomes Ark's field context (`data-scope="field"`). |
| —                                    | `define-agent.ts`                     | the only new code: `defineAgent`, `useAgent`, `held-machine.ts`, the button and input machines (`src/machines/`), the machine wrapper (focus actions and effects, the agent's `send`), the instance adapter, the parts reader.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |

Shape edits. The ported code reads ui-sdk's own shapes in known places; each is edited to read zag's, and the plan
lists every site with its file:line:

- DOM conventions: `data-slot="<component>-<part>"` becomes zag's `data-scope="<component>" data-part="<part>"`
  (`registry.ts:284` `closedPopup`, `agent.ts:445`, and every `slot === "..."` comparison: zag's `data-part` values are kebab-case,
  `clear-trigger`, `item-text`). A part's slot is the part the instance bound the element as (its own part getter's
  `data-part`), never the attribute on the element, which an `asChild` parent can overwrite.
- Values: zag's select, combobox, listbox, tags-input and slider hold a list even when single. ui-sdk already handles
  list-holding components (`agent.ts` L2670, a single value becomes a list of one); the sites that branch on
  "holds a list" keep ui-sdk's literal `Array.isArray(state.value)` (decided in review: no `multiple` substitute).
- Items: ui-sdk reads item data from `state.items` or `agent.items(api)` (`agent.ts` `fromData` L201-262,
  `disabledItems` L328, `api.internal.isBranch`). Ours read zag's collection, which select, combobox and listbox expose
  as `api.collection` (`@zag-js/collection@1.47.0`): `value` is `getItemValue(item)`, `label` is
  `stringifyItem(item)`, disabled is `getItemDisabled(item)`, groups come from `group()`, lookups from `find` / `has` /
  `findMany`; a tree reads `TreeCollection`'s `getNodeChildren`, `isBranchNode`, `getNodeValue`, `stringifyNode`,
  `getNodeDisabled`. `defineAgent`'s `items` defaults to `api.collection`, so a list component declares nothing for
  its items; tabs, accordion-like and menu components without a collection give `items` from their parts.
- Action names: zag's, not ui-sdk's (`clearValue`, not `clear`). Each kit component's `actions` list comes from its zag
  api, and ui-sdk's agent key for the same component is the guide to which ones. The `agentTools` descriptions keep
  ui-sdk's text, which names `setValue`, `setChecked`, `setOpen` and `press`; zag uses those names too.
- Part fields: ui-sdk's `part.props.value` / `.disabled` (`agent.ts:319, 336`) read zag's `data-value` /
  `data-disabled` on the element.

Lint: the ported names include ones ending in "Of" (`nameOf`, `textOf`, `rowOf`, `labelOf`, ...), which
`conciv/no-of-suffix` refuses. AGENTS.md exempts files copied from opencode so they keep the source's names; this
design adds `packages/ui-kit-system/src/agent/` to that exemption so the port stays line-for-line comparable.

### 4. One UI agent per widget

The shell (`frontend-defaults`) creates, once per widget mount and before any plugin renders: the registry, the agent
(`createAgent({registry, allow, timeout})`) and the history (`createHistory({agent})`), and provides the registry
through a Solid context that `useAgent` reads. A plugin view built from `ctx.ui` uses kit components, so it
is in the registry with no code; `PluginArea` (`frontend-app-api/src/plugin/plugin-area.tsx`) records which plugin owns
it, and the snapshot carries that owner.

### 5. How agents reach it

```
Claude in chat ──┐
outside agent ───┼─ MCP: direct tools and code mode   backend-defaults/src/engine/api/mcp.ts
hub ─────────────┤   forwards each engine's MCP        (#1287, open)
conciv CLI ──────┘   conciv tools agent <cmd>          cli/src/tools.ts, built from the engine's tool catalog
        │
engine tools agent_snapshot, agent_act, agent_query, agent_history
        │  emit `call` on the widget's own engine socket, with session and tab; await `result`
widget (frontend-defaults): answers from its UI agent
        │
registry ← every kit machine made by defineAgent
```

- Targeting, by the widget's browser tab: the shell already registers the browser tab of the session it shows with the
  engine's `Tab.Service` (`frontend-defaults/src/runtime/plugin/host-apis.tsx:579-592`, `openBrowserTab`,
  `runtime/browser-tab/open-browser-tab.ts:152`). An rpc event is broadcast to every widget on the engine (`emit`
  publishes with only a location, `backend-app-api/src/core/rpc.ts:93-104`; `event.subscribe` filters by type only,
  `router.ts:585-587`), so a call carries the `tabId` it is for, and a widget answers only a call for its own
  `browserTab.id`. The engine picks the tab with `browserTabs.list(sessionId)`, races the answer against the tab
  going away and a timeout, and sends `cancel` on either; this is the shape the page plugin's `exchange` already has
  (`plugins/page/src/connection.ts:262-287`), written here in core for the widget's own components. Drive mode's
  pattern (`simulated-ui.ts`) is not used: it answers from whichever widget replies first, never times out, and is
  dev-only.
- `UiAgent` in `@conciv/protocol`: event `call {requestId, tabId, request}`; methods `result {requestId, outcome}`,
  `allow {requestId, action}` (section 6), `changed {tabId, change, callId?}`, and `cancel` from the engine as an event
  `cancel {requestId, tabId}`. Every input zod-parsed at the edge.
- Session: every tool call has one. `registry.invoke` reads the caller's `x-conciv-session` per call
  (`engine/api/rpc/mount.ts:172-193`, `router.ts:465`), and MCP always resolves one (`engine/app.ts:521-529`: the
  header, else the agent's own native session row, else an anonymous external row). Claude in the chat and the CLI
  send the widget's session; the hub and `conciv tools --tab` address a widget's tab, and a hub call into a tab names
  that tab's session, which is what its consent (`admitOutside`) is checked against (`engine/api/rpc/README.md`, the
  `makeHubAdmission` entry). So the session always picks the widget.
- The four tools are declared once in the engine's tool registry, by an internal plugin in `backend-defaults`
  (`core/tool/plugin/ui-agent.ts`, listed in `core/plugin/internal.ts` `pre`, as `core/tool/plugin/server.ts` is). That
  is the only place agents look tools up, and a tool there reaches chat, MCP, the hub and the CLI with no more code:
  `conciv tools agent act --steps '[...]'` (the CLI groups by the prefix before `_`). Their input schemas and
  descriptions are ui-sdk's `agentTools` (`agent.ts` L3973-4020), verbatim; `agent_history` is ours (entries, seek,
  undo by source).
- `act` input is ui-sdk's: `{steps: [{ref, action, args}]}`; the result is ui-sdk's `{ok, error?, steps, open?,
  appeared, values}`, with its refusal messages. A session with no widget fails with
  `No conciv widget shows this session. Open the widget on this session, then call again.`
- Changes into the chat, as ui-sdk's "Observe Changes" (collect outside changes, and before the agent's next turn
  take them with `splice(0)` into the context sent to the model): the widget sends each settled change with
  `changed`; the engine plugin keeps each session's changes in a list it owns, and its `ctx.session.hook('context')`
  (opencode's per-request transform) takes them into that model request's messages in `describeEntry` wording. No
  inbox row and no `synthetic`: a queued inbox item starts the next turn in opencode (its `queue` delivers after the
  current work), and a change must never start one. A change stamped with an `act` call's `callId` is not put into that call's own session: the
  agent that made it has it in its `act` result. A person's, the app's (`programmatic`) and another caller's changes
  are put in.

### 6. Permissions (ui-sdk `connect-an-agent/permissions.mdx`, in this PR)

- `allow(step, {signal})` is asked before each resolved action, with ui-sdk's `AgentAction`
  (`{ref, component, label?, action, args, confirm?}`), after an item's label is resolved to its value; a list that
  must open to resolve a label is asked first with the label (`agent.ts` L2411-2440, verbatim). The engine's
  permission service exists only in the engine (`backend-app-api/src/core/permission.ts:114, 264-288`), so the
  widget's `allow` calls `UiAgent.allow`, and the engine runs
  `assert({sessionId: <the pending call's session>, action: 'agent.act', resources: [label ?? ref], metadata: {confirm}, ...})`
  inside the permission cards' settling scope (`engine/runtime/permission-cards.ts:214`), so the card goes when the
  ask ends; `Effect.timeout` of ui-sdk's 5 minutes; the widget's abort `signal` sends `cancel`.
- Default rule: with no rule, the permission service asks (`evaluate` returns `ask`), which would put a card on every
  step. ui-sdk's default without `allow` is that every action runs except marked ones; ours ships the same as a
  default `allow` rule for `agent.act`. A step under `data-agent-confirm` always asks: `fallback: 'ask'` and no
  `save`, so an earlier "always allow" never answers it.
- The card's title is built from `action + resources` and its body from `metadata`
  (`engine/runtime/permission-cards.ts:158-177`); a confirm step's title is the confirm sentence, so the person reads
  "Charges $20 to your card for 1,000 credits" as the question.
- `data-agent-confirm="<sentence>"` on any element marks everything inside it as needing the person: the snapshot
  carries `confirm`, the card shows the sentence (several marks joined by semicolons), and without an answer the step
  fails with ui-sdk's `Needs a person: "...". Ask them to ... themselves.`; a no fails with
  `The person said no to "...".` A mark on a tab, section or collapsible keeps it closed to a step that looks behind
  what is closed.
- `data-agent-hidden` and `data-agent-secret`, and the unmarked rules (password, card and one-time-code fields are
  secret; a hidden input, `hidden`, `aria-hidden`, a closed `<details>` and CSS-hidden components are left out; an
  `inert` region lists as disabled), come with `marks.ts` and `agent.ts`, verbatim. Changes inside
  `data-agent-hidden` still reach `observe` (our logs) and not `agent.subscribe`.
- Cancel: a kit component's change callback gets ui-sdk's `details.source` and `details.cancel()` (section 2, the
  `cancel` row), so an app can refuse an agent's value the way ui-sdk's apps do. A Slider or Number Input step also
  commits once, as a drag does.
- `allow` covers actions only: what is not `data-agent-hidden` stays readable through `snapshot` and `query`.

### 7. Logging (evlog)

The widget logs with `log` from `evlog`, and `client/src/log/widget-log.ts` drains it to the engine's log store
(`rpc.logs.write`). The layer logs, with action `agent`:

- each `act`: steps, refs acted on, ok, or the failed step and ui-sdk's message;
- each `query`: its input and the number of matches;
- each settled change: ref, component, label, key, source, reason; values redacted by ui-sdk's rules (`[redacted]`
  for password, card, one-time-code and `data-agent-secret` fields);
- history seek, undo and clear;
- dev-only: a misspelled `data-agent-*` mark (ui-sdk's `checkMarks`).

The engine tools log through the Effect logger (`evlog/effect`): tool, session, tab, duration, ok.

### 8. Which kit components get `defineAgent`

Every kit component that wraps a zag machine with state a person changes, with actions taken from ui-sdk's agent
keys for the same component where it has one (`components/*/*.ts`, 51 declare one) and from the zag api otherwise:
select, combobox, listbox, tabs (`reveals`), dialog, popover, hover-card, menu, checkbox, switch, radio-group,
segment-group, slider, number-input, password-input (`secret`), pin-input (`secret`), tags-input, editable,
color-picker, collapsible (`reveals`), splitter. Toast, tooltip, avatar and progress have nothing an agent should do
and are left out. Buttons and text fields that are not zag machines get ui-sdk's built-ins (`press`, `setValue` on an
input) through the registry's plain-element path (decided: in from day one).

### 9. Tests

- `ui-kit-system/test/e2e/agent.e2e.test.tsx` (browser mode): one journey per user flow, each through the real
  components inside a registry: snapshot lists a Select with label, value, items and actions; `act` refuses an
  unknown item and an unknown action with ui-sdk's messages; `act` sets a value by label, and the trigger shows it; a
  person picks another, and `subscribe` hears `agent` then the person's source; history undoes only the agent's change;
  a step on a control behind a closed tab opens the tab (`reveals`); `query({within, text})` finds a choice.
- `backend-defaults` `test/it`: a real engine from `createEngine`, a widget in
  browser mode bound to it, `agent_act` from the engine reaches the widget and returns ui-sdk's result; a call with no
  widget fails with its message.
- The refusal wording is asserted against ui-sdk's messages, copied, not paraphrased.

## Decided (2026-12-01, with the maintainer)

- Permissions are in this PR (section 6).
- Every zag-backed kit component owns its machine through `useAgent`, with `@zag-js/solid` and each
  `@zag-js/<component>` as direct `ui-kit-system` dependencies at Ark 5.40's versions.
- `defineAgent` takes zag's `connect`; `useAgent({agent, props})` starts the machine, builds the api, tags agent calls
  and registers; one object argument everywhere.
- Every tool call carries a session: `registry.invoke` reads it per call from the `x-conciv-session` header
  (`engine/api/rpc/mount.ts:172-193`, `router.ts:465`); the call goes to the widget whose browser tab belongs to that
  session (section 5). A call that reaches no widget showing it fails with its error.
- Cancel: kit change callbacks gain ui-sdk's `{reason, source, cancel}` (section 2).
- `conciv/no-of-suffix` is exempted for `packages/ui-kit-system/src/agent/`.
- Plain buttons and inputs are in the registry from day one ("press Save" needs them), through zag machines the kit
  writes, ported from ui-sdk's Button and Input (section 1). Minimal exports: one path,
  `@conciv/ui-kit-system/agent`, with only what another package imports (section 1).
- An agent's step never takes focus from the chat composer (section 2).
- Source: ui-sdk's input tracking, ported (section 2); exact, not guessed.
- Asking the person: the existing approval card, through the engine's permission service. No `agent.act` rule: the
  default agent's `*` allow already runs unmarked steps, and `data-agent-confirm` steps ask through `fallback: 'ask'`
  (which applies only under a `*` rule); the card's title is the confirm sentence (section 6).
- Changes reach the chat agent's next model request through a `context` hook (not the session inbox), except changes the agent made itself: a
  person's, the app's and another agent's (an outside agent over MCP, the hub or the CLI) are told; each `act` call
  tags its changes with its caller's session, so its own are not echoed back (section 5).
- The engine half lives in `backend-defaults`, beside chat. No plugin.
- The contract is `UiAgent` (`@conciv/protocol/ui-agent`); ui-sdk's `agentTools` and `describeEntry` live there so the
  engine reads them without Solid. History requests carry a `callId` like `act`.
- Components are reached as ui-sdk reaches them: a popover only `setOpen`s (no `reveals`), so an agent presses a
  trigger, then acts on what opened.
- No `useButtonAgent`: every raw button calls `useAgent({agent: buttonAgent, props})`. Plugins may import
  `@conciv/ui-kit-system/agent` (the whiteboard pin uses it).
- Only two journey tests: the kit journey (`ui-kit-system`) and one engine journey on the real engine
  (`frontend-defaults`).

## Left to the builder

- The exact event-to-source table, from reading each zag machine's `send` calls.
- Splitting ui-sdk's long functions only where our 1,000-line file budget forces it, keeping order.
- Which zag `on<Key>ChangeEnd` props exist per component for `commit`.
