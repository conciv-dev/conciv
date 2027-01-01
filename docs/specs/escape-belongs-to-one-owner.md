# Escape belongs to one owner

## The problem

Nine layers in the panel each have to remember to stop the Escape they answer. Four do. The rest
lose the user their whole panel, and a tenth layer added tomorrow starts broken.

Measured on `main` (`d4e6bc4865`), pressing a trigger through `agent_act` with the caret in the
composer and then Escape:

```
LAYERGAP Session options   fab=true  composers=1   (fixed by #1989)
LAYERGAP Model: Opus 5.5   fab=false composers=0
LAYERGAP Connection        fab=false composers=0
```

`fab=false composers=0` is the panel gone.

### Why it happens

`@zag-js/dismissable` registers Escape on the **document in the capture phase** and only marks it:
`escape-keydown.mjs` adds `keydown` with `{capture: true}`, and `dismissable-layer.mjs`
`onEscapeKeyDown` calls `event.preventDefault(); onDismiss(event)` with no `stopPropagation`.

So the layer closes **before** the key reaches the panel. Everything below then sees an Escape that
is marked but has no live layer to point at.

`leaveOnEscape` (`frontend-defaults/src/lib/escape.ts`) skips a marked Escape, with one exception: a
key raised on an editable is the screen's, because ProseMirror answers every Escape in the composer
with `preventDefault()` and lets it through. An agent press is exactly that case — it deliberately
moves no focus (`ui-kit-system/src/agent/use-machine.ts`, `focusMoves`), so the caret stays in the
composer and the dialog's Escape is raised on the editable. The panel reads the dialog's key as its
own and leaves.

### Why our layer stack cannot answer it

`frontend-app-api/src/lib/layers.ts` is a passive query:

```ts
anyOpen: () => stack().some((layer) => layer.isOpen())
```

By the time the panel asks, on the way up, the layer has already closed in the capture phase and
`isOpen()` is false. Registering the session menu in the stack would not have helped. The structure
is right; it answers _"is a layer open now"_ when the question is _"did a layer just take this
key"_.

`abc466f7e1` already tried the other direction — a `layerTookEscape` latch recording, in the capture
phase, whether a layer took the key, read later by the handler on the way up. Its own last commit
removed it: a hidden capture listener plus a second handler on the same element with mutable state
between them, duplicated at the root. That verdict stands. The answer is not to bring the latch
back.

## What opencode does

`_ref/opencode/packages/ui/src/context/dialog.tsx` and `dialog-machine.ts`, with the same shape
again in `components/popover.tsx`.

**One listener owns Escape**, at the window, in the capture phase — not one per layer:

```ts
makeEventListener(window, 'keydown', onKeyDown, {capture: true})
```

**It dispatches into a stack machine and then stops the key**:

```ts
if (event.target instanceof Element && event.target.closest('[data-owns-escape]')) return
dispatch({type: 'dismiss'})
event.preventDefault()
event.stopPropagation()
```

Three things fall out of that, each of which is one of our defects:

1. **The stack decides ownership.** `dismiss` is defined as applying "only while `id` is the top
   open dialog", and `selectTopDialog` resolves it. No layer decides independently, so no layer can
   forget.
2. **A closing entry stays in the stack.** `DialogEntry` is `"open" | "closing"`, and a closing
   entry remains through its exit animation. The stack never goes empty in the window between
   dismissal and the key arriving somewhere else — which is precisely our timing hole.
3. **The opt-out is a DOM marker, not registration.** `[data-owns-escape]` on a control that owns
   its own Escape: an inline rename, a scaled diagram preview, a popover's own content. In
   `components/popover.tsx:84` the same check is scoped — a marked owner that is itself one of the
   open layers does not opt out, so the layer still closes.

That marker is what replaces our `defaultPrevented` + `insideEditor` pair, which exists only because
ProseMirror marks every Escape. A composer that owns its Escape would say so in the DOM instead of
the screen inferring it.

## How a new component cannot forget

This is the part that matters, and it is where we are better placed than opencode. Their stack still
has to be opted into: a raw Kobalte popover written tomorrow would not be in it. Ours does not have
to be, because of two chokepoints that already exist.

### 1. Every kit machine already goes through one function

`ui-kit-system/src/agent/use-machine.ts` wraps zag's `useMachine` so the agent can act on a
component (`agent: {actions: ['setOpen']}`). **32 components in the kit import it**, and a layer
cannot exist without a machine. So registration belongs there, as a side effect of creating the
machine — not as a call a component author has to remember.

### 2. A positioner is a layer — which is exact, not a heuristic

An earlier draft of this spec proposed sniffing zag's machine props
(`props.includes('onEscapeKeyDown')`). **Enumerating the whole installed set disproved it**, which is
why the spec asked for the enumeration before trusting the signal:

```
popover    esc:true   menu       esc:true   dialog   esc:true
combobox   esc:false  select     esc:false  hover-card esc:false   <- layers it MISSES
editable   esc:false  tags-input esc:false                          <- not layers, but it CATCHES
                                                                       them via onInteractOutside
```

`editable`'s Escape cancels a rename; it must stay the control's. So no prop combination separates
layers from inline controls.

The exact signal is structural and already exists: **a floating layer is a thing with a Positioner.**
`ui-kit-system/src/layered-positioner.tsx` has `placedPositioner` and `layeredPositioner`, and all
eleven floating namespaces go through them — popover, menu, dialog, drawer, combobox, select,
hover-card, color-picker, tooltip, floating-panel. `editable` and `tags-input` have no positioner and
are correctly outside.

So registration lives in `placedPositioner` — but **an entry's lifetime is the positioner's, and its
openness is a separate question.** Measured: all eleven namespaces mount their positioner while
closed. `@ark-ui/solid` 5.40.0 renders `MenuRootProvider`'s children under `PresenceProvider`
regardless of `open`, and `MenuPositioner`'s own presence gate sits inside that child, after our
wrapper has run. `lazyMount` and `unmountOnExit` do not change it.

So the entry carries an `isOpen` accessor and the stack counts only entries that are open. A new
layer is in the stack on the day it is written, having done nothing, because it cannot float without
a positioner.

### The ordering that makes an open accessor work

Reading `isOpen()` is only truthful if we are asked before zag closes the layer, and that is a
question of listener order, not phase. zag registers its Escape listener **on the document, in the
capture phase, when a layer opens**. Our owner registers **on the document, in the capture phase,
once, when the provider mounts** — before any layer exists.

Listeners on the same target in the same phase fire in registration order, so ours runs first, while
the layer is still open. It dismisses the top open entry itself and calls `stopImmediatePropagation`
so zag's listener never sees the key. That is why the owner drives dismissal rather than letting zag
dismiss and reacting to it, and it is also why the earlier draft of this design — read the stack
late, on the way up — could not work.

**This ordering is the new load-bearing assumption and must be proven before anything is built on
it.**

### 3. The one way left to bypass it is a lint error

A component could still render a raw Ark root instead of the kit's. That is the gap
`packages/oxlint-plugin/src/no-raw-positioner.js` already closes for `Positioner`: it keys on
_rendering_ `<X.Positioner>` where `X` is a value import from `@ark-ui/solid`, with no allow-list.
The same rule shape, extended to the layer roots, makes the bypass an error rather than a silent
gap — and that rule is already proven in this repo.

Together: a layer is registered because it has a machine, the machine is ours because the component
cannot get one otherwise, and not getting one is a lint failure. There is no step a person performs
and therefore no step a person forgets.

## What we would build

A pure machine plus one owner, matching the repo's `*-machine.ts` convention (synchronous,
`(input, previous) => output`, no Effect, no IO).

- `escape-stack-machine.ts` — entries with `open | closing`, `attempt` identifying one mount so a
  reused id never collides, and a `dismiss` that resolves to the top open entry or nothing. Pure, so
  the nested cases are testable without a browser.
- One capture-phase listener at the widget root — the place that already owns the resize Escape —
  dispatching into the machine and stopping the key.
- `placedPositioner` registers an entry for the lifetime of the positioner, so `layeredPositioner`
  inherits it by construction and all eleven namespaces are covered without a call site changing.
- `no-raw-positioner.js` already makes the one remaining bypass — rendering a raw Ark positioner — a
  lint error, with no allow-list. That rule exists and is proven; nothing new is needed for it.
- `[data-owns-escape]` for a control that answers its own Escape, scoped as opencode scopes it.

### What this is not

Not the deleted latch: one machine, one listener, no per-screen capture phase, no mutable state
shared between two handlers on one element.

Not a per-call-site fix. #1989 fixed the session menu by hand, in the pattern
`anchored-listbox.tsx:111` established. That pattern is correct and the four layers that use it are
safe — it just has to be remembered nine times, and was not.

## What the spec must settle before any code

1. **The nested case.** Slash list inside the composer inside the panel. Escape must close the slash
   list and leave the composer and panel alone; a second Escape cancels a run; a third closes the
   panel. Prove it against the machine, then in `composer.e2e.test.tsx`, which covers this today.
2. **Whether stopping at the root breaks a layer that wants the key to continue.** zag's own
   `layerStack` dismisses only the topmost layer, so nested layers already expect one Escape each.
   State it, do not assume it.
3. **The tooltip.** `tooltip-machine.ts:283` already stops Escape. Does it become an entry, or stay
   outside the stack?
4. **Dialogs.** `ui-kit-system/src/dialog.tsx:124` defaults `closeOnEscape` to false and relies on
   the login dialog registering an always-open layer. That interacts with `anyOpen()` and must keep
   working.
5. **The three journeys that must not regress**: `shell.e2e` ("closes it every way the shell
   offers" — Escape still closes the panel when that is what the person meant), `agent.e2e`, and
   `composer.e2e`.
6. **Whether a positioner mounts only while its layer is open**, in every namespace we ship. The
   whole design rests on it: an entry exists for the positioner's lifetime, so a namespace that
   mounts its positioner while closed would hold an entry that is not a layer. Verify before relying
   on it.

### Settled

- **The signal** is the positioner, not zag's props — measured above.
- **The nested case** (slash list inside the composer inside the panel) is covered today by
  `composer.e2e.test.tsx`; the stack gives Escape to the top open entry only, which is the semantics
  zag's own `layerStack` already has.
- **The tooltip** (`tooltip-machine.ts:283`) and the slash list (`anchored-listbox.tsx:111`) stop
  Escape by hand today. They become entries and the hand-written stops go — they were the pattern
  nine authors forgot.
- **Dialogs** keep `closeOnEscape={props.dismissable ?? false}`: a non-dismissable dialog takes the
  key and does nothing, which is what a modal should do, and an entry makes that explicit instead of
  depending on the login dialog registering an always-open layer.
- **Leaks and cost** get their own task: fifty open/close cycles must leave the stack empty, because
  every entry closes over its layer's scope; and a key that is not Escape must not touch the store.

## Cost and ceiling

Touches `ui-kit-*`, which `AGENTS.md` says needs the maintainer's specific request. Nine call sites
get simpler; the kit gains one machine and one listener.

The ceiling if we do nothing: eight layers stay broken, every new layer is broken by default, and
the knowledge lives in a README paragraph that nine authors did not read.
