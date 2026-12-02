# Widget Agent Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every agent (chat, MCP, hub, `conciv` CLI) reads and uses the widget's kit components through ui-sdk's agent
layer, ported onto the kit's zag machines.

**Architecture:** ui-sdk's `page/` layer (registry, marks, observe, agent, history, stage) and its input tracking are
ported into `ui-kit-system/src/agent/`, their state moved into our machines and owned per widget. Each zag-backed kit
component declares `defineAgent({machine, connect, actions})` and calls `useAgent({agent, props})`, which starts the
machine, builds the api, tags agent calls and registers it. The shell owns one UI agent per widget and answers the
engine's `agent_*` tools (a core plugin in `backend-defaults`) over the widget's own socket.

**Tech Stack:** Solid 1.9, Ark UI 5.40, zag 1.47.0, Effect 4 (engine edge), oRPC/zod (`@conciv/protocol`), evlog,
vitest browser mode.

**Spec:** `docs/superpowers/specs/2026-12-01-widget-agent-design.md` (read it first; this plan argues from it).
Reference source: `_ref/vercel-ui` at `941398e` (`packages/core/src/page/`, `foundation/`). zag:
`node_modules/.pnpm/@zag-js+*@1.47.0`.

## Global Constraints

- Port, don't re-invent: ported functions keep ui-sdk's names, order, data shapes and message text; the only edits are
  the ones the spec's section 3 lists (state into machines, shape edits, kernel replacements). Nothing from PR #1306.
- No module state (`conciv/no-module-state`): every ui-sdk module `Map`/`Set`/`let` becomes machine state or a field of
  the widget's owner. Constant tables (regexes, word lists, `agentTools`) stay module constants.
- Our machines: state union on `status`, `createXState()`, pure `transitionX(state, event) -> {state, effects}`,
  `selectX(state)` readers, an owner holding `{state}` (pattern: `frontend-app-api/src/plugin/store-machine.ts` +
  `stores.ts`).
- New functions take one object argument. Ported ui-sdk functions keep their signatures.
- No raw `createSignal`/`createEffect`, no classes, no comments, no `as`/`any`, no IIFEs, no em dashes.
- `@zag-js/solid` and each `@zag-js/<component>` used become direct `ui-kit-system` dependencies at `1.47.0` exact.
  Only `ui-kit-system` imports Ark or zag.
- `conciv/no-of-suffix` is exempt for `packages/ui-kit-system/src/agent/**`.
- Values: zag holds lists (select, combobox, listbox, tags-input, slider) as arrays; "holds a list" reads the
  component's `multiple` state key. Items come from `api.collection` (`getItemValue`, `stringifyItem`,
  `getItemDisabled`, `group`; trees: `getNodeChildren`, `isBranchNode`, `getNodeValue`, `stringifyNode`,
  `getNodeDisabled`).
- Redaction: `[redacted]` for password, card, one-time-code and `data-agent-secret` values, everywhere: snapshot, act
  results, change events, logs, session inbox, tool output.
- Tool names: namespace `agent`, tools `snapshot`, `act`, `query`, `history` (`agent_act` etc.). Inputs and
  descriptions for `snapshot`/`act`/`query` are ui-sdk's `agentTools` (`agent.ts` L3973-4020), verbatim.
- Every tool call has a session (`registry.invoke` reads `context.session.id`); a call goes only to the widget showing
  that session.
- Exports: a name is exported only when another package imports it. `ui-kit-system` gets one new path,
  `./agent` (`src/agent.ts` listed in `tsdown.config.ts` with `unbundle: true`), exporting exactly
  `defineAgent`, `useAgent`, `buttonAgent`, `inputAgent`, `AgentRegistryProvider`, `AgentOwnerScope`,
  `createRegistry`, `createAgent`, `createHistory`, `agentTools` and the types `AgentComponent`, `AgentStep`,
  `ActResult`, `ObservedChange`. Nothing is added to the kit's `.` entry.
- Agents and gates: commit locally after each task, do NOT push, do NOT open a PR. Run only the test files the task
  touches (`pnpm vitest run <file>` in the package). Browsers headless.

## Review Focus

1. A component inside the widget's shadow root: labels, rows, sections and `aria-labelledby` resolve inside that root
   (ui-sdk's `composedClosest`, `getRootNode`), never against `document`. Test in Task 4.
2. A component that unmounts during a step (a dialog that closes on Save): the step reports it in `gone`, the call does
   not throw, and its entry is retired. Test in Task 4.
3. Two widgets showing two sessions: an `agent_act` from session A changes only A's widget. Test in Task 9.
4. A controlled component whose parent refuses the value, and a change callback that calls `details.cancel()`: the
   step fails with ui-sdk's `didn't take: it is still ...` and the value is unchanged. Test in Task 3.
5. An agent step while the person's focus is in the chat composer: focus stays in the composer after the step (a
   select opened and set, a dialog opened). Test in Task 6.

## Tests (overrides every task's test lines)

Behaviour only, through what a user and an agent do. The whole feature has exactly **two test files, one journey
each**:

1. **The kit journey**: `packages/ui-kit-system/test/e2e/agent.e2e.test.tsx`, one (journey steps: an agent and a person use
   the kit) with one `it`: kit components rendered inside a registry in a shadow root, and an agent and a person
   using them in turn. Tasks 3 to 6 each append their steps to this one test, in order. `testBudget` 1.
2. **The engine journey**: `packages/frontend-defaults/test/e2e/agent.e2e.test.tsx`, one (journey steps: an agent drives
   the widget through the engine) with one `it`: a real engine from `createEngine` (browser mode), the full shell
   from `renderTestApp`, and the agent tools called the way an agent calls them. Tasks 8 and 9 append to it. The
   package's `testBudget` goes up by 1.

No unit tests of internals: no machine transition tables, no schema mirrors, no helper tests. Where a task below says
"write the failing test", it means "append these steps to its journey, and run that one file". The bullets under a
task are consecutive steps of the journey, not separate tests.

---

### Task 1: Kit test setup, dependencies, and the pure ported helpers

**Files:**

- Create: `packages/ui-kit-system/vitest.config.ts`, `packages/ui-kit-system/src/agent/support.ts`,
  `packages/ui-kit-system/src/agent/accessible-name.ts`, `packages/ui-kit-system/src/agent/marks.ts`,
  `packages/ui-kit-system/src/agent/modality.ts`
- Modify: `packages/ui-kit-system/package.json` (deps, `"test": "vitest run"`),
  `.oxlintrc.json` (no-of-suffix override for `packages/ui-kit-system/src/agent/**`), `AGENTS.md` (the exemption line
  beside the opencode one)
- Test: none of its own (setup and ported helpers; the kit journey covers them)

**Interfaces:**

- Produces (ui-sdk names, verbatim behaviour):
  - `support.ts`: `foldText`, `composedClosest`, `composedContains`, `documentOrder`, `inDocumentOrder`, `sameValue`,
    `isDisabledElement` (from `text/match.ts`, `platform/platform.ts`, `kernel/order.ts`, `kernel/store.ts`,
    `forms/form.ts`, only these functions and what they call).
  - `accessible-name.ts`: `accessibleName`, `apart`, `labelElements`, `namedByContent`, `roleOf`,
    `hasAccessibleName` (whole file, 218 lines).
  - `marks.ts`: `checkMarks`, `confirmOf`, `isOffLimits`, `isSecret`, `nameOf`, `textOf`, `unread`. `checkMarks`
    logs a dev-only evlog warning (`log.warn({action: 'agent', message, mark})`) instead of `#dev`.
  - `modality.ts`: `createModality({root: Document | ShadowRoot}) -> {sourceOf(event?: Event): ChangeSource, dispose(): void}`
    (ui-sdk's `sourceOf`, `trackInput`, `isSyntheticPointer`, `clickSource`, `currentSource`; the module `installed`,
    `scheduled`, `modality`, `lastPointer`, `keyTarget`, `windowLeft` become this closure's state), plus
    `resolveSource({reason, eventSource, cause}) -> ChangeSource` (`kernel/details.ts:301-316`, `cause` passed in) and
    `type ChangeSource = 'mouse' | 'touch' | 'pen' | 'keyboard' | 'virtual' | 'programmatic' | 'agent'`.

- [ ] **Step 1:** Add deps `@zag-js/solid`, `@zag-js/core`, `@zag-js/collection` at `1.47.0` exact; add
      `vitest.config.ts` with `concivTest({browser: true, environment: 'happy-dom'})` from `@internal/vitest-config`
      (dev dep); `test` script; `pnpm install`.
- [ ] **Step 2:** Port the four files as listed. Copy function bodies from ui-sdk; strip comments (lint does).
- [ ] **Step 3:** Run `pnpm exec oxlint packages/ui-kit-system` and `pnpm turbo run typecheck --filter=@conciv/ui-kit-system`.
      Expected: no errors.
- [ ] **Step 4:** Do not commit: the fallow commit gate refuses files nothing imports yet. Leave the work in the
      working tree; Task 3 commits Tasks 1 to 3 together.

### Task 2: Registry machine and registry

**Files:**

- Create: `packages/ui-kit-system/src/agent/registry-machine.ts`, `packages/ui-kit-system/src/agent/registry.ts`,
  `packages/ui-kit-system/src/agent/observe.ts`
- Test: none of its own (the kit journey covers it from Task 3)

**Interfaces:**

- Consumes: Task 1 (`nameOf`, `textOf`, `isOffLimits`, `isSecret`, `checkMarks`, `unread`, `labelElements`,
  `sameValue`, `ChangeSource`).
- Produces:
  - `type AgentInstance = {id: string; name: string; get(): Record<string, unknown>; api: () => Record<string, unknown>; parts(): Bound[]; options: () => object}`
  - `type AgentDefinition = {actions?: readonly string[]; closed?: boolean; items?: (api: never) => unknown; reveals?: boolean; shown?: (state: never) => boolean; secret?: boolean; controlled?: readonly string[]; commits?: readonly string[]}`
  - `type Part = {slot: string; key?: string; el: HTMLElement}`, `type Bound = Part`
  - `type ObservedChange` exactly ui-sdk's (`registry.ts:31-56`).
  - `createRegistry() -> Registry` with
    `Registry = {watch(input: {instance: AgentInstance; definition: AgentDefinition}): () => void; report(input: {id: string; key: string; value: unknown; previous: unknown; details: {reason: string; source: ChangeSource}}): void; settle(input: {id: string; key: string; value: unknown; details: {reason: string; source: ChangeSource}}): void; cancel(input: {id: string; key: string; source: ChangeSource}): void; listen(input: {listener: (change: ObservedChange, parts: Bound[]) => void; live?: boolean}): () => void; elementsOf(ref: string): HTMLElement[]; read(): RegistryView}`
    where `RegistryView` gives the agent read access to ui-sdk's `entries`, `offPage`, `placeOf`, `leftFrom`,
    `canceled` and the readers `bound`, `componentLabel`, `rowOf`, `rowElementOf`, `shownParts`, `ownParts`,
    `stateKeys`, `setterOf`, `refresh`, `retire`, `keepOffPage`, `commitStep`.
  - `observe(input: {registry: Registry; listener: (change: ObservedChange) => void; within?: Element | (() => Element | null | undefined); live?: boolean}) -> () => void`,
    `elementOf(input: {registry: Registry; ref: string}) -> HTMLElement | undefined`.
  - Machine: `RegistryState`, `createRegistryState()`, `transitionRegistry(state, event)`, events `added`, `retired`,
    `remembered`, `changed`, `committed`, `canceled`, `stepCommitted`; effects `notify` (listeners), `keepOffPage`.
    `retiredLimit = 500`, off-page limit `50`, as ui-sdk.

- [ ] **Step 1:** Port `observe/registry.ts` into `registry-machine.ts` (the state and every write site as events)
      and `registry.ts` (`createRegistry` owner + the verbatim readers). Shape edits from spec section 3: `closedPopup`
      is `[data-part="content"][hidden]` scoped by `data-scope`; slot names are zag part names. `fieldInput`/`fieldOf`
      read Ark's field context (`data-scope="field"`). Port `observe/observe.ts` over `Registry`.
- [ ] **Step 2:** Run `pnpm exec oxlint packages/ui-kit-system` and the package typecheck. Expected: no errors.
- [ ] **Step 3:** Do not commit (as Task 1); Task 3 commits it.

### Task 3: defineAgent, useAgent and the Select

**Files:**

- Create: `packages/ui-kit-system/src/agent/define-agent.ts`, `packages/ui-kit-system/src/agent/held-machine.ts`,
  `packages/ui-kit-system/src/agent/agent-context.tsx`
- Modify: `packages/ui-kit-system/src/select.tsx` (own the machine: `useAgent` + `Ark.RootProvider`),
  `packages/ui-kit-system/package.json` (`@zag-js/select`, the `./agent` export), `packages/ui-kit-system/tsdown.config.ts` (the `./agent` entry), new `packages/ui-kit-system/src/agent.ts` (the minimal export list from Global Constraints; nothing added to `ui-kit-system.tsx`)
- Test: the kit journey (create it; `testBudget` 1)

**Interfaces:**

- Consumes: Task 2 (`Registry`, `AgentDefinition`, `AgentInstance`, `Part`), Task 1 (`createModality`,
  `resolveSource`).
- Produces:
  - `defineAgent<Schema extends MachineSchema, Api>(definition: AgentDefinition & {machine: Machine<Schema>; connect: (service: Service<Schema>, normalize: NormalizeProps<PropTypes>) => Api; actions: readonly MethodName<Api>[]}) -> Agent<Schema, Api>`,
    `type MethodName<Api> = {[Key in keyof Api]: Api[Key] extends (...args: never[]) => unknown ? Key : never}[keyof Api] & string`.
    plus `props: readonly string[]` (zag's own `select.props`, for splitting machine props). `Agent` holds the
    machine with its focus `implementations.actions` and `implementations.effects` wrapped: skipped for a transition
    whose event carries the agent's stamp (spec section 2, Focus).
  - `held-machine.ts`: `HeldState`, `createHeldState({keys, initial})`, `transitionHeld(state, event)`; events
    `requested {key, value, zagDetails, source, callId?}`, `canceled {key}`, `propChanged {key, value}`; effects
    `callApp {key, zagDetails, details}` and `report {key, value, previous, details: {reason, source, callId?}}`, the
    latter only when the rendered value changed.
  - `useAgent<Schema, Api>(input: {agent: Agent<Schema, Api>; props: Partial<Schema['props']>}) -> Accessor<Api>`:
    id from `createUniqueId()`, `dir` from Ark's `useLocaleContext`, `getRootNode` from `useEnvironmentContext`,
    field ids/flags from `useFieldContext` (as Ark's `useX`, `@ark-ui/solid` `dist/chunk/FG6NPOM6.js:59, 199-201`);
    machine props split by `agent.props`; every `controlled` key (default `['open', 'value', 'checked']`, those the
    machine has) passed as a controlled prop from the held machine with `useAgent`'s own `on<Key>Change` (zag's
    controlled path: a request only calls the callback); `useMachine`; the api is
    `createMemo(() => agent.connect(service, normalizeProps))` over the service whose `send` stamps
    `{source: 'agent', callId}` while the agent runs one of this component's actions and queues a microtask after
    zag's to end that window; registers `{instance, definition}` with the registry from context and unregisters on
    `onCleanup`; with no registry, only the machine, held state and api. The app's own controlled prop, when it passes
    one, feeds `propChanged` (observed without a raw `createEffect`).
  - `AgentRegistryProvider(props: ParentProps<{registry: Registry}>)`, `AgentOwnerScope(props: ParentProps<{owner: string}>)`,
    `useAgentRegistry() -> Registry | undefined`.
  - Kit change callbacks gain ui-sdk's second argument: `onValueChange(details, {reason, source, cancel})` etc.
- Select: `defineAgent({machine: select.machine, connect: select.connect, actions: ['setOpen', 'setValue', 'clearValue'], closed: true})`.

- [ ] **Step 1: Write the failing test** `agent.e2e.test.tsx`, (journey steps: a kit select reports to the widget registry),
      one journey (render `Select` labelled "Region" with items Europe `eu`, North America `na`, inside
      `AgentRegistryProvider` with `createRegistry()`; collect `observe` changes):
  - the person opens the select and clicks "Europe"; changes are exactly
    `[{key: 'open', value: true, source: 'mouse'}, {key: 'value', value: ['eu'], previous: [], source: 'mouse', label: 'Region'}, {key: 'open', value: false, source: 'mouse'}]`
    (fields matched with `expect.objectContaining`);
  - a `Select` whose `onValueChange` calls `details.cancel()` when `value[0] === 'na'`: the person picks
    "North America" and the trigger still shows "Europe"; no `value` change is observed;
  - outside a provider the same select renders and changes with no error;
  - a select controlled by its parent (`value` signal in the test host): the parent sets `['na']` from code and the
    registry hears `{key: 'value', value: ['na'], previous: ['eu'], source: 'programmatic'}`; a parent that refuses
    (does not move its prop) on the person's pick produces no `value` change.
- [ ] **Step 2:** Run `pnpm vitest run test/e2e/agent.e2e.test.tsx`. Expected: FAIL.
- [ ] **Step 3:** Implement `define-agent.ts`, `agent-context.tsx`, move `select.tsx` to `useAgent` +
      `Ark.RootProvider` (parts unchanged), add `@zag-js/select@1.47.0`.
- [ ] **Step 4:** Run the test. Expected: PASS.
- [ ] **Step 5: Commit** Tasks 1 to 3 as three commits in order, each with its own pathspec:
      `feat(ui-kit-system): port ui-sdk's marks, accessible name and input tracking`,
      `feat(ui-kit-system): port ui-sdk's registry and observe onto a registry machine`,
      `feat(ui-kit-system): defineAgent and useAgent; the select owns its machine`. If the gate still refuses an
      earlier commit alone, make it one commit with all three subjects in the body.

### Task 4: The agent (snapshot, act, query, subscribe)

**Files:**

- Create: `packages/ui-kit-system/src/agent/agent-machine.ts`, `packages/ui-kit-system/src/agent/agent.ts`,
  `packages/ui-kit-system/src/agent/guard.ts` (owner field type only)
- Test: the kit journey (append the steps below)

**Interfaces:**

- Consumes: Tasks 1-3.
- Produces (ui-sdk's shapes verbatim, `agent.ts` L47-119, L3491-3498):
  - `createAgent(input: {registry: Registry; allow?: Allow; timeout?: number}) -> {snapshot(): AgentComponent[]; act(input: {steps: AgentStep[]}, options?: {signal?: AbortSignal}): Promise<ActResult>; query(input: {text?: string; within?: string; kind?: string; closed?: boolean; from?: number}): Promise<AgentComponent[] | {error: string}>; subscribe(listener: (change: ObservedChange) => void): () => void; tools: typeof agentTools}`
    (ported methods keep ui-sdk's two-argument `act`).
  - `type Allow = (step: AgentAction, context: {signal: AbortSignal}) => boolean | Promise<boolean>`,
    `AgentComponent`, `AgentStep`, `AgentAction`, `AgentChange`, `ActResult`, `agentTools` exported.
  - The agent runs an action as `instance.api()[action](...args)` with the component's `acting` flag set (Task 3).
- Edits beyond the spec's list: none. Per-call state (`queue`, `scanned`, `shownInCall`, L2054-2068 reveal state) is
  `agent-machine.ts`; `unfound`, `guessed`, `unanswered` are fields of the agent's closure.

- [ ] **Step 1: Write the failing tests**, (journey steps: an agent uses the kit select), one journey on the Task 3
      select inside a widget-like shadow root (Review Focus 1):
  - `snapshot()` equals `[{ref: 'c1', component: 'select', label: 'Region', value: [], actions: ['setOpen', 'setValue', 'clearValue'], items: [{value: 'eu', label: 'Europe'}, {value: 'na', label: 'North America'}]}]`;
  - `act({steps: [{ref: 'Region', action: 'setValue', args: ['Asia']}]})` returns `ok: false`, `error.step: 0`, and
    `error.message` starting `No item "Asia" in Region (c1). Its items: Europe, North America.` (ui-sdk L2785; the
    suffix is whatever ui-sdk's `act` adds, L3477);
  - `act` with `action: 'press'` fails with `select c1 takes no press now. It takes: setOpen, setValue, clearValue.`;
  - `act` `setValue` `['North America']` returns `ok: true`, the trigger shows "North America", and `subscribe`
    heard `{key: 'value', value: ['na'], source: 'agent'}`; then the person picks "Europe" and `subscribe` heard
    `source: 'mouse'`;
  - `query({within: 'Region', text: 'eur'})` returns the select with `items: [{value: 'eu', label: 'Europe'}]`;
  - controlled: a select whose parent ignores `onValueChange` fails `setValue` with
    `setValue on Region (c1) didn't take: it is still [].` (Review Focus 4); the same for a select whose
    `onValueChange` calls `details.cancel()` on an agent's value.
- [ ] **Step 2:** Run the file. Expected: the new describe FAILS.
- [ ] **Step 3:** Port `agent/agent.ts` into `agent.ts` + `agent-machine.ts` with the spec's shape edits (lists by
      `multiple`, items from `api.collection`, zag part attributes for `part.props.value/disabled`). `registerTools` not
      ported. `agentTools` verbatim.
- [ ] **Step 4:** Run the file. Expected: PASS.
- [ ] **Step 5: Commit** `feat(ui-kit-system): port ui-sdk's agent: snapshot, act, query, subscribe`.

### Task 5: History and staging

**Files:**

- Create: `packages/ui-kit-system/src/agent/history-machine.ts`, `packages/ui-kit-system/src/agent/history.ts`,
  `packages/ui-kit-system/src/agent/stage.ts`
- Test: the kit journey (append the steps below)

**Interfaces:**

- Consumes: Task 4 (`createAgent` result and its guarded act on the owner).
- Produces: `createHistory(input: {agent} & HistoryOptions)` (ui-sdk's, one object) (`history.ts:127`), returning
  `{entries(), position(), subscribe(fn), seek(to), undoSource(source), clear(), destroy()}`; `describeEntry`;
  `HistoryEntry`, `HistoryOptions`; `stageChanges(agent, changes)` and `StagedChange`. State `entries`, `position`,
  `count`, `restoring` in `history-machine.ts`.

- [ ] **Step 1: Write the failing test** (journey steps: history goes back through agent and person changes):
      agent sets Region to North America, person sets a second select "Plan" to Pro; `entries()` are two, sources
      `agent` then `mouse`; `undoSource('agent')` puts Region back to `[]` and leaves Plan `['pro']`; `describeEntry`
      of the first is `Agent set Region to ["na"]` (ui-sdk's `show` formatting).
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Port `history/history.ts` and `history/stage.ts`, reading the registry through the agent.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5: Commit** `feat(ui-kit-system): port ui-sdk's history and staging`.

### Task 6: Every zag-backed kit component, plus buttons and inputs

**Files:**

- Modify (each to `defineAgent` + `useAgent` + `RootProvider`): `combobox.tsx`, `listbox.tsx` /
  `anchored-listbox.tsx`, `tabs.tsx`, `dialog.tsx`, `popover.tsx`, `hover-card.tsx`, `menu.tsx`, `checkbox.tsx`,
  `switch.tsx`, `radio-cards.tsx`, `segment-group.tsx`, `slider.tsx`, `number-input.tsx`, `password-input.tsx`,
  `pin-input.tsx`, `tags-input.tsx`, `editable.tsx`, `color-picker.tsx`, `collapsible.tsx`, `splitter.tsx`;
  `button.tsx`, `text-field.tsx`, `tooltip-icon-button.tsx` (through the button and input machines, below); also the five already on `RootProvider`
  (color-picker, pin-input, tooltip, anchored-listbox, virtual-json-tree) leave Ark's `useX` hooks: about 26 in all
- Modify: `packages/ui-kit-system/package.json` (each `@zag-js/<component>@1.47.0`)
- Test: the kit journey (append the steps below)

**Interfaces:**

- Consumes: Tasks 3-4.
- Produces the button and input machines in `packages/ui-kit-system/src/machines/{button,input}/` (zag's split:
  `*.machine.ts`, `*.connect.ts`, `*.anatomy.ts`, `*.props.ts`, `*.types.ts`; `createMachine` from `@zag-js/core`),
  ported from ui-sdk's `components/button/button.ts` and `components/input/input.ts`, and `buttonAgent` /
  `inputAgent` (`defineAgent` over them, actions `['press']` and `['setValue', 'clear']`). Exported from
  `@conciv/ui-kit-system/agent` only as `buttonAgent` and `inputAgent`.
- Commit callbacks per component: `onValueChangeEnd` (slider, color-picker), `onValueCommit` (number-input); the
  builder confirms each in its `*.machine.mjs` and lists them in the commit message with the action table.
- Actions per component: the zag api methods that match ui-sdk's agent key for the same component
  (`components/<name>/<name>.ts` in ui-sdk, the `agent:` key), renamed to zag's method names; `reveals: true` for
  tabs and collapsible; `secret: true` for password-input and pin-input; `closed: true` where ui-sdk sets it. The
  builder writes the table into the commit message.

- [ ] **Step 1: Write the failing tests**:
  - (journey steps: a step finds a control behind a closed tab): tabs "Profile" / "Notifications", a switch
    "Weekly digest" on Notifications; `act` `[{ref: 'Weekly digest', action: 'setChecked', args: [false]}]` selects
    the tab and turns it off; result `changes` include the tab's `value`.
  - (journey steps: press reaches plain kit buttons): a TextField "Project name" and a Button "Save";
    `act([{ref: 'Project name', action: 'setValue', args: ['Atlas']}, {ref: 'Save', action: 'press'}])` returns
    `ok: true` and the Save handler received "Atlas".
  - (journey steps: a component that leaves during a step) (Review Focus 2): a dialog whose Save button closes it;
    `act([{ref: 'Save', action: 'press'}])` returns `ok: true` with the dialog's ref in that step's `gone`, and the
    next `snapshot()` no longer lists it.
  - (journey steps: secret fields stay redacted): a PasswordInput filled by the person snapshots `value: '[redacted]'`
    and its change reads `[redacted]`.
  - (journey steps: an agent step leaves focus where it was) (Review Focus 5): focus an input outside the kit
    components, `act` opens the select and sets a value and opens a dialog; `document.activeElement` within the root
    is still that input (asserted with `toHaveFocus()`).
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Convert each component; keep every existing story rendering.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5: Commit** `feat(ui-kit-system): every zag-backed kit component and plain buttons join the agent`.

### Task 7: The UI agent contract

**Files:**

- Create: `packages/protocol/src/ui-agent.ts`; export from `@conciv/protocol` (`package.json` `exports`
  `./ui-agent`)
- Test: none of its own (the engine journey covers the contract)

**Interfaces:**

- Produces `UiAgent = defineRpc({id: 'conciv.agent', methods: {result: {input: {requestId, outcome: AgentOutcomeSchema}}, allow: {input: {requestId, action: AgentActionSchema}, output: z.boolean()}, changed: {input: {tabId: BrowserTabId, change: ObservedChangeSchema, callId: z.string().optional()}}}, events: {call: {schema: {requestId, tabId: BrowserTabId, request: AgentRequestSchema}}, cancel: {schema: {requestId, tabId: BrowserTabId}}}})`
  with `AgentRequestSchema = discriminatedUnion('type', [snapshot, act {steps, callId}, query {...}, history {op: 'entries' | 'seek' | 'undoSource' | 'clear', ...}])`,
  `AgentOutcomeSchema` (`success {value: z.json()}` | `failure {message}`), zod schemas for ui-sdk's `AgentStep`
  (`{ref: string, action: string, args?: unknown[]}`, strict), `AgentAction`, `ObservedChange`. `BrowserTabId` is
  the tab id the shell registers with the engine's `Tab.Service`.

- [ ] **Step 1:** Implement. Run the package typecheck. Expected: no errors.
- [ ] **Step 2: Commit** `feat(protocol): the ui agent rpc`.

### Task 8: The shell owns the UI agent and answers the engine

**Files:**

- Create: `packages/frontend-defaults/src/agent/ui-agent.tsx`, `packages/frontend-defaults/src/agent/README.md`
- Modify: `packages/frontend-defaults/src/runtime/plugin/root.tsx` (provide the registry around the plugin host),
  `packages/frontend-app-api/src/plugin/plugin-area.tsx` (`AgentOwnerScope owner={plugin id}`)
- Test: the engine journey (create it; `testBudget` + 1)

**Interfaces:**

- Consumes: Tasks 3-5 (`createRegistry`, `createAgent`, `createHistory`, `AgentRegistryProvider`,
  `AgentOwnerScope`), Task 7 (`UiAgent`).
- Produces `UiAgentHost(props: ParentProps)`: per widget mount, creates registry, agent (with `allow` calling
  `client.rpc(UiAgent).allow`, and the abort `signal` leaving the call; `createAgent` returns `{agent, guarded}` and
  `guarded` goes only to `createHistory({agent, guarded, ...})`, never anywhere else; `agent.destroy()` and the
  history's `stop()` run in `onCleanup`), history, and `createModality` on the
  widget root; subscribes to `call` and `cancel` events and answers only those whose `tabId` is the widget's own
  `browserTab.id` (the tab the shell registers through `openBrowserTab`, `runtime/plugin/host-apis.tsx:579-592`),
  with `result`; a `cancel` aborts that call's signal; sends each settled change with `changed` and the stamped
  `callId` when an `act` made it; logs with evlog (`action: 'agent'`): each act (steps, refs, ok or failed step + message),
  query (input, match count), change (ref, component, label, key, source, reason, redacted value), history op.
  Mounted always, not as a dev entry.

- [ ] **Step 1: Write the failing test** (journey steps: the widget answers agent calls for its session) with
      `renderTestApp({engine})` over the fake engine extended for `UiAgent` (extend `@internal/test-utils`'s fake
      engine to emit `call` and record `result`/`changed`, matching the real engine): the fake emits
      `{type: 'snapshot'}` for the widget's tab and receives a success whose value lists the composer's model select;
      a `call` for another tab gets no answer; a person's change in the settings select reaches `changed` with no
      caller.
- [ ] **Step 2:** Run `pnpm vitest run test/e2e/agent.e2e.test.tsx` in `packages/frontend-defaults`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5: Commit** `feat(frontend-defaults): each widget owns a UI agent and answers the engine`.

### Task 9: The engine's agent tools

**Files:**

- Create: `packages/backend-defaults/src/core/tool/plugin/agent.ts`
- Modify: `packages/backend-defaults/src/core/plugin/internal.ts` (add `AgentTools.Plugin` to `pre`)
- Test: the engine journey (append the steps below)

**Interfaces:**

- Consumes: Task 7 (`UiAgent`), Task 8 (the widget side).
- Produces `Plugin = {id: 'conciv.tool.agent', effect(ctx)}` (pattern `core/tool/plugin/server.ts`):
  - `ctx.rpc.register(UiAgent, {result, allow, changed})`. Each tool `execute` picks the widget's tab with
    `ctx.browserTabs.list(context.sessionId)`, emits `call {requestId, tabId, request}`, and races the `result`
    (`Deferred`) against the tab leaving and a timeout, emitting `cancel` on either (the shape of the page plugin's
    `exchange`, `plugins/page/src/connection.ts:262-287`); no tab for the session fails with
    `No conciv widget shows this session. Open the widget on this session, then call again.`
  - `allow` runs `Permission.Service.assert({sessionId: <the pending call's session>, action: 'agent.act', resources: [label ?? ref], metadata: {confirm}, ...})`
    inside the permission cards' settling scope (`engine/runtime/permission-cards.ts:214`), `Effect.timeout` 5
    minutes; a `confirm` step uses `fallback: 'ask'` and no `save`, and its card title is the confirm sentence
    (`permission-cards.ts:158-177`). No `agent.act` rule is added: the default agent's `{action: '*', resource: '*', effect: 'allow'}` already runs
    unmarked steps without a card, as ui-sdk's default, and an explicit `agent.act` allow would stop `fallback: 'ask'`
    from asking for a confirm step (`fallbackRules` applies only under a `*` rule).
  - `changed` puts ui-sdk's `describeEntry` wording into the tab's session with `Session.Service.synthetic`
    (`engine/runtime/plugin-sessions.ts:167`) as `{delivery: 'queue', resume: false}`, merging changes that arrive in
    one burst into one message, and skips a change whose `callId` belongs to a call from that same session.
  - `ctx.tool.transform`: `editor.namespace({name: 'agent', description})`; `editor.add` `snapshot`, `act`, `query`
    with ui-sdk's `agentTools` input schemas and descriptions (as Effect `Schema`), and `history`.
  - Logs through the Effect logger: tool, session, duration, ok.

- [ ] **Step 1: Write the failing tests**:
  - frontend-defaults (journey steps: an agent acts on the widget through the engine): real engine from
    `createEngine` in browser mode, `renderTestApp({engine})`; `concivToolCall('agent_act', {steps: [{ref: '<the model select label>', action: 'setValue', args: ['<a model label>']}]})`
    returns `ok: true` and the composer shows the model; a second widget on another session is untouched
    (Review Focus 3); a step on a `data-agent-confirm` button shows the approval card titled with the sentence and a
    denial returns `The person said no to "<sentence>".`; an unmarked step shows no card; a person's change reaches
    the session inbox as one queued message and starts no turn; the agent's own `act` change does not.
- [ ] **Step 2:** Run the engine journey file. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the engine journey file. Expected: PASS. Check `conciv tools agent --help` lists the four commands against a
      dev engine.
- [ ] **Step 5: Commit** `feat(backend-defaults): agent tools reach the widget over its own socket`.

### Task 10: Docs, changeset and gates

**Files:**

- Modify: `packages/ui-kit-system/README.md` (the agent folder, defineAgent/useAgent), `AGENTS.md` (one line under
  Solid & Ark landmines: kit components own their machine through `useAgent`), `.changeset/widget-agent.md`
  (one patch entry naming `@conciv/ui-kit-system`, `@conciv/app`, `@conciv/protocol`, `@conciv/backend-defaults`;
  the fixed set bumps together).

- [ ] **Step 1:** Write the docs and changeset.
- [ ] **Step 2:** Run `pnpm exec fallow audit --changed-since main --format json`; fix anything introduced.
- [ ] **Step 3:** Run `pnpm conciv-publish check-changesets --require-coverage --base origin/main` and
      `pnpm conciv-publish check-test-budget`. Expected: pass, with `ui-kit-system` at 1 and `frontend-defaults` up by 1.
- [ ] **Step 4: Commit** `docs: widget agent`.
