# Escape belongs to one owner — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One owner decides who an Escape belongs to, so every floating layer — and every layer added later — stops the key it answers without its author doing anything.

**Architecture:** A pure stack machine holds one entry per open layer, retaining an entry while it closes. `placedPositioner` registers an entry for the lifetime of any positioner, which is the exact definition of a floating layer and is already lint-enforced. One capture-phase listener at the widget root asks the machine who owns the key, dismisses that layer and stops the event.

**Tech Stack:** Solid, zag-js/Ark UI, `@solid-primitives/event-listener`, vitest browser mode.

**Spec:** `docs/specs/escape-belongs-to-one-owner.md`

## Global Constraints

- Engine code is Effect; this is all browser code, so no Effect anywhere in it.
- A `*-machine.ts` is pure: `(input, previous) => output`, synchronous, no IO, no Solid, no DOM.
- No code comments at all. No IIFEs. Functions, not classes. No module-level state.
- No `any`, `as` or `@ts-ignore`. No test-only export, option or branch.
- Solid: no raw `createSignal`/`createEffect` in new code.
- No dependency patches — fix it in our layer.
- Changeset is patch only, naming `@conciv/*` packages.
- `testBudget` rises only by the cases added, with a per-case account in the commit body.
- Commit message ends with: `Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>`

## Review Focus

1. **A layer unmounted without closing** (route change, parent `Show` flipping) must leave no entry — this is the leak, and the stack is a long-lived signal.
2. **Two layers opening in the same tick** (a menu that opens a dialog) must produce two entries with distinct identity, so a reused component id cannot collide.
3. **A layer that closes while another is closing** must not pop the wrong entry; `closing` entries are retained and are not dismissal targets.
4. **An Escape with no layer open** must reach the screen unchanged — this is `shell.e2e`'s "closes it every way the shell offers".
5. **A control that owns its own Escape inside a layer** (inline rename in a menu, the composer's slash list) must keep the key; the owner marker is checked before the stack is consulted.

---

### Task 1: The stack machine

**Files:**

- Create: `packages/ui-kit-system/src/layer-stack-machine.ts`
- Test: `packages/ui-kit-system/test/unit/layer-stack-machine.unit.test.ts`

**Interfaces:**

- Produces: `type LayerEntry = {readonly id: number; readonly status: 'open' | 'closing'; readonly ownsEscape: boolean; readonly isOpen: () => boolean}`, `type LayerStackState = {readonly issued: number; readonly entries: readonly LayerEntry[]}`, `type LayerStackEvent = {type: 'open'; ownsEscape: boolean} | {type: 'close'; id: number} | {type: 'closed'; id: number} | {type: 'escape'}`, and `transitionLayers(event: LayerStackEvent, previous: LayerStackState): LayerStackState`.
- `topOpen(state: LayerStackState): LayerEntry | undefined` returns the last entry whose status is `open` **and whose `isOpen()` is true** — a positioner mounts while its layer is closed, so status alone is not openness.
- `escapeTarget(state: LayerStackState): number | undefined` returns the id `escape` would dismiss, or undefined when nothing would.

`issued` is a monotonic counter: `open` mints `id = issued + 1`, so a remount never reuses an id. The initial state is `{issued: 0, entries: []}`.

- [ ] **Step 1: Write the failing tests**

```ts
test('an open mints a distinct id even for two layers in the same tick', () => {
  const one = transitionLayers({type: 'open', ownsEscape: false}, {issued: 0, entries: []})
  const two = transitionLayers({type: 'open', ownsEscape: false}, one)
  expect(two.entries.map((entry) => entry.id)).toEqual([1, 2])
})

test('escape targets the top open entry and leaves a closing one alone', () => {
  const one = transitionLayers({type: 'open', ownsEscape: false}, {issued: 0, entries: []})
  const two = transitionLayers({type: 'open', ownsEscape: false}, one)
  const closing = transitionLayers({type: 'close', id: 2}, two)
  expect(escapeTarget(closing)).toBe(1)
  expect(closing.entries.map((entry) => entry.status)).toEqual(['open', 'closing'])
})

test('a closing entry is retained until closed, then removed', () => {
  const open = transitionLayers({type: 'open', ownsEscape: false}, {issued: 0, entries: []})
  const closing = transitionLayers({type: 'close', id: 1}, open)
  expect(closing.entries).toHaveLength(1)
  expect(transitionLayers({type: 'closed', id: 1}, closing).entries).toHaveLength(0)
})

test('escape on an empty stack targets nothing and changes nothing', () => {
  const empty = {issued: 3, entries: []}
  expect(escapeTarget(empty)).toBeUndefined()
  expect(transitionLayers({type: 'escape'}, empty)).toBe(empty)
})

test('a layer that owns its escape is dismissed by escape like any other', () => {
  const owning = transitionLayers({type: 'open', ownsEscape: true}, {issued: 0, entries: []})
  expect(escapeTarget(owning)).toBe(1)
})

test('closed for an id that is gone changes nothing', () => {
  const state = {issued: 2, entries: []}
  expect(transitionLayers({type: 'closed', id: 1}, state)).toBe(state)
})
```

- [ ] **Step 2: Run them and watch them fail**

Run: `cd packages/ui-kit-system && pnpm vitest run test/unit/layer-stack-machine.unit.test.ts`
Expected: FAIL, `transitionLayers` is not defined.

- [ ] **Step 3: Implement `transitionLayers`, `topOpen` and `escapeTarget` in `layer-stack-machine.ts`**

Return `previous` unchanged, by reference, for an event that changes nothing — the tests assert identity (`toBe`), and the driver relies on it to avoid a pointless store write.

- [ ] **Step 4: Run them and watch them pass**

Run: the same command. Expected: PASS, 6 tests.

- [ ] **Step 5: Commit**

```bash
git add packages/ui-kit-system/src/layer-stack-machine.ts packages/ui-kit-system/test/unit/layer-stack-machine.unit.test.ts
git commit -m "feat(ui-kit-system): a layer stack decides who an Escape belongs to"
```

---

### Task 2: The stack driver and its context

**Files:**

- Create: `packages/ui-kit-system/src/layer-stack.tsx`
- Test: `packages/ui-kit-system/test/e2e/layer-stack.e2e.test.tsx`

**Interfaces:**

- Consumes: Task 1's `transitionLayers`, `escapeTarget`, `LayerStackState`.
- Produces: `LayerStackContext` (a Solid context), `useLayerStack(): LayerStack | undefined`, and
  `type LayerStack = {enter: (dismiss: () => void, ownsEscape: () => boolean) => void; escape: () => boolean}`.
- `enter` registers for the caller's lifetime and calls `onCleanup` itself; the caller passes no cleanup.
- `escape()` dismisses the top open layer and returns true, or returns false when there was none.

Hold the state in a `createStore` with `reconcile`, not a signal of an array. `enter` dispatches `open`, keeps the minted id, and on cleanup dispatches `close` then `closed` so an unmount that never closed still leaves no entry — that is Review Focus 1.

- [ ] **Step 1: Write the failing test**

```tsx
test('a layer leaves no entry when it unmounts without closing, and escape finds nothing after', async () => {
  const seen: boolean[] = []
  function Probe() {
    const stack = useLayerStack()
    return <button onClick={() => seen.push(stack!.escape())}>ask</button>
  }
  const [show, setShow] = createSignal(true)
  render(() => (
    <LayerStackProvider>
      <Probe />
      <Show when={show()}>
        <Entering dismiss={() => {}} />
      </Show>
    </LayerStackProvider>
  ))
  await userEvent.click(screen.getByRole('button', {name: 'ask'}))
  setShow(false)
  await userEvent.click(screen.getByRole('button', {name: 'ask'}))
  expect(seen).toEqual([true, false])
})
```

`Entering` is a two-line local component in the test file that calls `useLayerStack()!.enter(props.dismiss, () => false)` and renders nothing.

- [ ] **Step 2: Run it and watch it fail**

Run: `cd packages/ui-kit-system && pnpm vitest run test/e2e/layer-stack.e2e.test.tsx`
Expected: FAIL, `LayerStackProvider` is not defined.

- [ ] **Step 3: Implement `LayerStackProvider`, `useLayerStack` and `enter` in `layer-stack.tsx`**

- [ ] **Step 4: Run it and watch it pass**

- [ ] **Step 5: Commit**

```bash
git commit -m "feat(ui-kit-system): the layer stack registers a layer for its lifetime"
```

---

### Task 3: Every positioner is an entry

**Files:**

- Modify: `packages/ui-kit-system/src/layered-positioner.tsx`
- Test: `packages/ui-kit-system/test/e2e/layer-stack.e2e.test.tsx` (extend)

**Interfaces:**

- Consumes: Task 2's `useLayerStack`.
- Produces: no new export. `placedPositioner` gains the registration, so `layeredPositioner` inherits it by construction.

This is the whole answer to "how does a new layer not forget": a positioner **is** a floating layer, all eleven namespaces already go through these two functions, and `packages/oxlint-plugin/src/no-raw-positioner.js` already makes rendering a raw Ark positioner a lint error. Nothing is registered by hand and no list is maintained. Do **not** detect layers from zag machine props — measured, that signal is wrong: it misses `combobox`, `select` and `hover-card`, and wrongly catches `editable` and `tags-input`, whose Escape cancels an edit and must stay theirs.

- [ ] **Step 1: Write the failing test**

```tsx
test('a positioner registers while it is mounted and leaves nothing behind', async () => {
  const Positioner = placedPositioner((props: {class?: string}) => <div {...props} data-probe />)
  const [show, setShow] = createSignal(true)
  const asked: boolean[] = []
  render(() => (
    <LayerStackProvider>
      <Ask onAsk={(answer) => asked.push(answer)} />
      <Show when={show()}>
        <Positioner />
      </Show>
    </LayerStackProvider>
  ))
  await userEvent.click(screen.getByRole('button', {name: 'ask'}))
  setShow(false)
  await userEvent.click(screen.getByRole('button', {name: 'ask'}))
  expect(asked).toEqual([true, false])
})
```

- [ ] **Step 2: Run it and watch it fail**

- [ ] **Step 3: Register in `placedPositioner`**

Call `useLayerStack()?.enter(dismiss, isOpen)` in the returned component's body. Optional chaining: a positioner rendered outside a provider (a story, a kit consumer) must still work.

**A positioner mounts even while its layer is closed.** Measured across all eleven namespaces, with `lazyMount` and `unmountOnExit`: `@ark-ui/solid` 5.40.0 renders the root provider's children under `PresenceProvider` regardless of `open`, and the positioner's own presence gate sits inside that child, after our wrapper runs. So an entry's lifetime is the positioner's, and its openness is the `isOpen` accessor the entry carries; `topOpen` counts only entries whose `isOpen()` is true. Take `isOpen` from the namespace's own API, not from a DOM read.

- [ ] **Step 4: Run it and watch it pass**

- [ ] **Step 5: Commit**

```bash
git commit -m "feat(ui-kit-system): a positioner is a layer the stack knows"
```

---

### Task 4: The widget root owns Escape

**Files:**

- Modify: `packages/frontend-defaults/src/routes/__root.tsx`
- Modify: `packages/frontend-defaults/src/app/*` wherever the kit providers are composed (find it; the provider must sit above every screen and every portal)
- Test: `packages/frontend-defaults/test/e2e/agent.e2e.test.tsx` (extend the existing journey)

**Interfaces:**

- Consumes: Task 2's `LayerStackProvider`, `useLayerStack`.

**Precondition, to prove first and stop on if false.** Reading `isOpen()` is truthful only if we are asked before zag closes the layer. zag registers its Escape listener on the **document**, capture phase, **when a layer opens**. Our owner registers on the **document**, capture phase, **once when the provider mounts** — before any layer exists. Listeners on the same target in the same phase fire in registration order, so ours runs first, while the layer is still open.

Prove it: open a real kit `Menu`, press Escape, and assert our handler saw `isOpen()` true. If it reads false, STOP and report — the design needs changing and that is the maintainer's, not yours.

Because our listener and zag's are on the same target, stopping the key needs `stopImmediatePropagation()`, not `stopPropagation()`. The owner dismisses the top open entry itself; zag never sees the key. When the stack answers false, do nothing at all — the key continues to the screen exactly as today, which is Review Focus 4.

Check the owner marker first: `event.target.closest('[data-owns-escape]')` returns before the stack is consulted, which is Review Focus 5.

This does not touch `lib/escape.ts`. Screens keep `leaveOnEscape` unchanged, and keep working, because a key the stack answered never reaches them.

- [ ] **Step 1: Extend the agent journey with the case that fails today**

In "the chat agent hears what changed and what it ran", after the agent opens the session options with the caret left in the composer, press Escape and assert the dialog is gone **and** the panel is still there:

```ts
await userEvent.keyboard('{Escape}')
await expect.element(page.getByRole('dialog', {name: 'Session options'})).not.toBeInTheDocument()
await expect.element(page.getByRole('dialog', {name: 'conciv chat agent'})).toBeVisible()
```

- [ ] **Step 2: Run it and watch it fail**

Run: `cd packages/frontend-defaults && pnpm vitest run test/e2e/agent.e2e.test.tsx`
Expected: FAIL at the panel assertion — the panel closed.

- [ ] **Step 3: Mount the provider and bind the listener**

`createEventListener(document, 'keydown', handler, {capture: true})` from the provider, not from the widget element: the widget root is below the document in the capture path, so a listener there runs after zag's and reads `isOpen()` false.

- [ ] **Step 4: Run it and watch it pass**

- [ ] **Step 5: Commit**

```bash
git commit -m "fix(widget): the widget root gives Escape to the layer that owns it"
```

---

### Task 5: The layers stop asking for themselves

**Files:**

- Modify: `packages/ui-kit-system/src/anchored-listbox.tsx:111-116`
- Modify: `packages/ui-kit-system/src/tooltip-machine.ts:283-287`
- Modify: `packages/frontend-defaults/src/shell/session-header.tsx` (remove what #1989 added)
- Test: `packages/frontend-defaults/test/e2e/composer.e2e.test.tsx` (unchanged, must still pass)

With the root deciding, a layer that also stops the key is doing the same job twice, and the hand-written copies are what nine authors forgot. Remove them and let the stack do it. `anchored-listbox` keeps `closeOnEscape={false}` and dismisses through the stack; the tooltip keeps closing on Escape.

Leave `dialog.tsx:124` alone: `closeOnEscape={props.dismissable ?? false}` means a non-dismissable dialog **takes** the key and does nothing with it, which is what a modal should do, and the stack entry now makes that explicit rather than relying on the login dialog registering an always-open layer.

- [ ] **Step 1: Run the three Escape journeys before touching anything, and record the numbers**

Run: `cd packages/frontend-defaults && pnpm vitest run test/e2e/composer.e2e.test.tsx test/e2e/shell.e2e.test.tsx test/e2e/agent.e2e.test.tsx`
Expected: all pass. Write the counts in the report; they are the before side.

- [ ] **Step 2: Remove the per-layer stops**

- [ ] **Step 3: Run the same three and compare**

Expected: identical counts. The nested case — slash list inside the composer inside the panel, one Escape each — is already covered by `composer.e2e.test.tsx`; if it fails, the stack's ordering is wrong and that is the bug, not the test.

- [ ] **Step 4: Commit**

```bash
git commit -m "refactor(ui-kit-system): a layer no longer stops the Escape the stack stops"
```

---

### Task 6: The leak and the cost, proven

**Files:**

- Test: `packages/ui-kit-system/test/e2e/layer-stack.e2e.test.tsx` (extend)

**Interfaces:** none; this task adds only checks.

- [ ] **Step 1: Write the leak check**

Open and close a layer 50 times, then assert the stack holds nothing. The stack is a long-lived store and every entry holds a `dismiss` closure over the layer's scope, so a missed unregister retains the whole component tree — that is the leak this names.

```tsx
test('fifty opens and closes leave the stack empty', async () => {
  // render a Positioner under a Show, flip it 50 times
  expect(entryCount()).toBe(0)
})
```

`entryCount` is read through a probe component in the test file, not through a test-only export from the product.

- [ ] **Step 2: Write the cost check**

Assert the listener does no work for a key that is not Escape: dispatch 100 `keydown` events for `a` with a layer open, and assert the dismiss callback was never called and the stack never changed identity. The handler returns on `event.key !== 'Escape'` before touching the store.

- [ ] **Step 3: Run both and watch them pass**

- [ ] **Step 4: Commit**

```bash
git commit -m "test(ui-kit-system): the layer stack empties and costs nothing per keystroke"
```

---

### Task 7: The nine, measured

**Files:**

- Test: `packages/frontend-defaults/test/e2e/agent.e2e.test.tsx` (one case, parameterised)

**Interfaces:** none.

The spec lists nine layers that lose the panel today. Two were measured (`Model: Opus 5.5`, `Connection`), the rest read from source. This proves the fix covers them rather than asserting it.

- [ ] **Step 1: Write one case over the triggers that can be opened by `agent_act`**

For each of `Model: Opus 5.5`, `Connection` and `Session options`: press the trigger through `agent_act` with the caret in the composer, press Escape, assert the panel survives. Keep it one test over a list, not one test per trigger — the budget is a review gate.

- [ ] **Step 2: Run it and watch it fail on `main`'s behaviour for the first two**

- [ ] **Step 3: Run it on the branch and watch it pass**

- [ ] **Step 4: Account for the budget and commit**

`@internal/frontend-defaults` rises by exactly the cases added; put the per-case account in the commit body.

```bash
git commit -m "test(frontend-defaults): every agent-opened layer leaves the panel standing"
```

---

## What this plan does not do

- It does not add `[data-owns-escape]` anywhere. The marker is read by Task 4 so an owner can opt out, but no current control needs it: the composer's own Escape (cancelling a run, closing the slash list) is owned by a layer or by `composer-input-adapter.tsx`, both of which already work. Adding markers speculatively is the kind of scaffolding that rots.
- It does not touch `lib/escape.ts` or `leaveOnEscape`. Screens are unchanged and `insideEditor` stays for what it was written for.
- It does not re-add the `layerTookEscape` latch `abc466f7e1` removed. One machine and one listener, no mutable state shared between two handlers on one element.
