# Widget agent actions

Status: layers 1 and 2 built (2026-12-01, branch `feat/kit-agent-actions`); layer 3 lists what the code offers, for
the maintainer to choose. Every claim about our code cites the file it was read in.

## Goal

Every agent (Claude Code in the chat, an outside agent over MCP or the hub, the `conciv` CLI, the simulation's drive)
can read the widget's components and their actions, and call an action, through the same code a user's input runs.
Shape from ui-sdk's agent layer (`_ref/ui-sdk`, docs `apps/docs/content/docs/agents/connect-an-agent/*`): an `agent`
key in the component definition, a snapshot, `act`, a change stream.

ui-sdk itself cannot be used: `@ui-sdk/solid` needs `solid-js ^2.0.0` (`packages/solid/package.json:461`, we are on
1.9), its bridge only sees its own `definePrimitive` instances (`foundation/kernel/primitive.ts:478`,
`page/observe/registry.ts:107-133`), and its registry and change source are module-level state (`registry.ts:96-106`,
`foundation/kernel/details.ts:295`). So the layer is ported, with state owned per widget.

## Layer 1: each kit component declares what an agent can do (built)

Each kit hook registers one surface (`ui-kit-system/src/agent.tsx`, `AgentSurface`): `kind`, the element that names
it and shows it, its `state`, its `actions` (each a zod tuple of its arguments and the call), and, for lists, `items`
and `closed`. `secret` redacts a value (TextField with `type="password"`). The actions are zag api methods
(`@zag-js/*@1.47.0` `*.types.d.ts`):

| kit file                     | kind             | state                                     | actions                                    | items              |
| ---------------------------- | ---------------- | ----------------------------------------- | ------------------------------------------ | ------------------ |
| `select.tsx`                 | select           | `open`, `value`, `disabled`               | `setOpen`, `setValue`, `clearValue`        | collection, closed |
| `combobox.tsx` (new `Root`)  | combobox         | `open`, `value`, `inputValue`, `disabled` | + `setInputValue`                          | collection         |
| `tabs.tsx` (new `Root`)      | tabs             | `value`                                   | `setValue`, `selectNext`, `selectPrev`     | its tabs, closed   |
| `dialog.tsx`, `popover.tsx`  | dialog, popover  | `open`                                    | `setOpen`                                  |                    |
| `switch.tsx`, `checkbox.tsx` | switch, checkbox | `checked`, `disabled`                     | `setChecked`, `toggleChecked`              |                    |
| `editable.tsx` (new `Root`)  | editable         | `value`, `editing`                        | `setValue`, `edit`, `cancel`, `submit`     |                    |
| `menu.tsx`                   | menu             | `open`                                    | `setOpen`, `select` when given `items`     | its items, closed  |
| `button.tsx`                 | button           | `disabled`                                | `press` (the button's own click)           |                    |
| `text-field.tsx`             | text-field       | `value`, `disabled`                       | `setValue` (sets the input, sends `input`) |                    |

Menu items: zag's menu api has no select-item method. `Menu.Root` takes `items` (`{label, disabled, onSelect}`) and
its `select(label)` runs that item's `onSelect`; ctx.ui's `Menu` passes its items, groups, radio items and checkboxes
(`frontend-app-api/src/plugin/ui.tsx`, `menuAgentItems`).

Labels are the accessible name of the trigger, input, list or content (`dom-accessibility-api`
`computeAccessibleName`, as the drive's `widget-dom.ts` reads them).

## Change source (built): the kit owns each machine

zag's solid `send` sets `eventRef.current = event` before it runs the transition
(`@zag-js/solid/dist/machine.mjs:206-213`), and a bindable's `set` calls `onChange` synchronously inside it
(`bindable.mjs:14-23`), so inside `onValueChange` the service's `event.current()` (`machine.mjs:72-79`, returned at
`:248`) is the event that caused the change. Ark keeps the service private (`useSelect` returns only
`createMemo(() => select.connect(service, normalizeProps))`, `@ark-ui/solid` `dist/chunk/FG6NPOM6.js:198-219`).

So each kit hook (`useSelect`, `useTabs`, ...) creates the service itself, as Ark's hook does: `useKitService`
(`agent.tsx`) calls `useMachine` with Ark's id, `dir` and `getRootNode` from Ark's exported `useLocaleContext` and
`useEnvironmentContext`, and `useFieldMachineProps` adds the field's ids and flags from `useFieldContext`, as each Ark
hook does. The kit's `Root` is that hook handed to Ark's `RootProvider`, with the machine's props split off by zag's
own `props` list (`rootMachineKeys` drops `dir` and `getRootNode`, which come from context). Menu needs none of this:
Ark's `useMenu` returns the service (`dist/chunk/L2Z54WYL.js:232-235`).

An agent's call goes through `connect` over the same service with a `send` that adds `source: 'agent'` to the event
(`agentService`); no machine reads `event.source` (checked in every `*.machine.mjs` we use). Each change callback
reports `source`: `agent` for those, else zag's `src` (`pointerup`, `keydown.enter`, `keyboard`) or the event type
(`TRIGGER.CLICK`, `VALUE.SET`, `CHECKED.TOGGLE`). No flag, timer or global listener.

Not covered: Collapsible. Ark's `useCollapsible` (`@ark-ui/solid@5.40.0` `dist/chunk/5WDOTHAF.js:36-58`) keeps the
service local (`:47`) and returns only the api plus `unmounted`, which it computes from a `createSignal` (`:48`) set
by a `createEffect` (`:49`) and the `lazyMount`/`unmountOnExit` props (`:56`); `CollapsibleContent` mounts on
`!api().unmounted` (`:26`) and `CollapsibleRootProvider` (`:72`) takes that api as given (typed
`UseCollapsibleReturn`, `dist/components/collapsible/index.d.ts:20-24`). Owning the machine means rewriting that
signal and effect in the kit (refused: no raw signal or effect, no copy of Ark internals), so Collapsible stays on
`Ark.Root`, outside the registry, until Ark returns the service from `useCollapsible` as it does from `useMenu`.

## Layer 2: the registry (built, option (a))

`ui-kit-system/src/agent.tsx`: `AgentProvider` creates one registry; with none in context a component registers
nothing (storybook, tests, other hosts). The shell provides one per widget mount, around the plugin host
(`frontend-defaults/src/runtime/plugin/root.tsx`). `PluginArea` (`frontend-app-api/src/plugin/plugin-area.tsx`),
which wraps every plugin render in `Contribution` and every plugin dialog, puts the plugin id in `AgentScope`, so a
component a plugin renders has `owner` set to that plugin's id.

`useAgentRegistry()` returns `{snapshot, act, subscribe}`:

- `snapshot()`: the shown components (element connected and `checkVisibility()`), each
  `{ref, kind, label, owner?, actions, items?, ...state}`; a disabled one has no actions. Refs (`c1`, `c2`, ...) stay
  while the component is mounted.
- `act({steps})`: each step `{ref, action, args}` names a ref or a label (case and accent folded); when a label names
  several, the one that takes the action wins, else `"X" names 2 components: c1 A, c4 B. Use a ref.` An action the
  component does not take: `select c1 takes no press now. It takes: setOpen, setValue, clearValue.` A closed list
  maps item labels to values and refuses others: `No item "Asia" in Region (c1). Its items: Europe, North America.`
  Arguments failing the zod tuple fail the step with zod's message. A failed step stops the call; earlier steps stay.
- `subscribe(listener)`: every change `{ref, kind, label, owner?, key, value, source}`.

Not in this PR (later): `reveals` (looking behind closed tabs), history and staging, `query`, permissions (`allow`).
Not ported: `shown` as a key (visibility is read from the element), off-page memory.

## Layer 3: who exposes it to agents (options, the page plugin is only a consumer)

What exists, read in the code:

- An engine tool is added by a plugin's engine part with `ctx.tool.transform(editor => editor.add({...}))`
  (`plugins/page/src/tools.ts:163-188`); permission asks go through `ctx.permission.assert` (`tools.ts:139-150`).
- Such a tool reaches every agent with no more code: MCP code mode `execute`/`discover_tools` and direct tools from the
  same registry (`backend-defaults/src/engine/api/mcp.ts:361-416`), the hub forwarding each engine's MCP (#1287), and
  `conciv tools <group>` built from the engine's tool catalog (`cli/src/tools.ts:46-80`).
- Engine to browser today: the page plugin's rpc (`plugins/page/src/rpc.ts:578-`) emits `control` to the tab
  (`connection.ts:268-271`); the browser pulls `command`, runs it, replies `result` (`attachment.ts:65-150`), with
  timeout, cancel and tab-gone handling (`connection.ts:261-290`). Any engine part can run a browser operation by name
  with `operate` (`rpc.ts:584`, `connection.ts:487-505`), which runs a `PageOperation` registered in the browser
  (`frontend-plugin-api/src/page.ts:35-40`, `attachment.ts:35-46`). tanstack (`plugins/tanstack/src/tools.ts:110-135`,
  `plugin-experimental.tsx:558`) and design (`plugin-experimental.tsx:41-55`) use it.
- The drive mode uses the same pull pattern on its own rpc (`frontend-defaults/src/drive/drive.ts`) and reads ARIA from
  the DOM (`drive/widget-dom.ts:142-230`).

Open: which package owns the engine tools and the browser end (a plugin of its own, core, or riding `operate`), and
whether the drive's DOM snapshot is replaced by the registry.

## Plugins

- A plugin view built from ctx.ui gets layer 1 with no code; its components belong to the plugin through
  `PluginContext`.
- A plugin's browser part reaching another plugin's actions, and a plugin's engine part calling a UI action: depend on
  layers 2 and 3.
- Existing plugin API that already acts on the shell: the composer handle (`frontend-plugin-api/src/host-apis.ts:114-140`:
  `text`, `insert`, `setText`, `setModel`, `setVariant`, `attach`, `focus`, `update`, `detach`; no `send`).

## The #1291 hero case, traced

The picker can grab any element without the mouse: the adapter's `capture(element, fallback)` builds the Grab
(`plugins/page/src/grab.ts:154-167`), and `makeGrabNotePicker`'s `pickAsNote(picking)` saves it and calls
`composer.attach(grabNote(...))` (`grab-note.ts:58-70`). A `pick(selector)` action is `pickAsNote(() => capture(el))`.
