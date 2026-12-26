# A plugin declares its bundler hooks in its definition

Status: proposed, not started. Successor to the work landing on `feat/plugin-definition-split`, which implements the
shape this replaces.

## The ask

A plugin has three places, and a reader can tell which world they are in from who handed them the context:

```ts
export default Plugin.define({
  enforce: 'pre',
  hooks: defineBundlerHook((ctx) => {
    ctx.inject(() => install())
    ctx.transform((code, id) => …)
  }),
  setup(ctx) { … },
})
```

- `hooks` runs in **Node**, inside the bundler. Its `ctx` is the bundler's: `transform`, `resolveId`, `load`, and the
  config it already reads (`root`, `base`, `mode`, `aliases`).
- `setup` runs in the **widget**, inside the Solid owner, with the plugin API it has today.
- The function handed to `ctx.inject` runs in the **page's own module graph**, before the app's code and before
  React. It is lifted out by the compiler, which anchors on the `inject` call rather than on a property name.

`beforeRegister` disappears. There is no third property to name, and no string for the compiler to match.

## What this replaces, and why

Two mechanisms do this work today, both wrong in a different way.

**`ctx.bundler` on the engine part.** A plugin registers hooks from its engine side
(`packages/backend-plugin-api/src/effect/bundler.ts`), the engine chains them
(`packages/backend-app-api/src/core/plugin.ts:182`), and `@conciv/unplugin` consumes them as one Vite plugin
(`packages/unplugin/src/core/plugin-bundlers.ts:14`). Three plugins use it: design's source stamping
(`packages/plugins/design/src/index.ts:118`), tanstack's devtools hooks
(`packages/plugins/tanstack/src/index.ts:52`) and, until the split landed, viewport's prelude injection
(`packages/plugins/viewport/src/index.ts:111`).

It is **inert on Turbopack**, which is the whole of CONCIV-206. The reason is structural, not a missing wire: a
Turbopack loader runs in its own worker, with no engine in the process, so a hook that is a closure over engine
services cannot be called from it. Nothing short of lifting the hook out of the engine fixes that.

**The compiler's property-name anchor**, which the current stack ships: the build reads `beforeRegister` out of the
definition's object literal and emits it. It works, but the anchor is a string, the lifted function receives nothing,
and the plugin's id has to be repeated into `experimental({id})` because a browser definition does not carry it.

## What the change buys

- **One mechanism.** A plugin's bundler side is declared in one file, beside its setup, and lifted by the build.
  `ctx.bundler` and the engine's hook chain go away.
- **Turbopack works.** A lifted hook is self-contained by construction — it closes over nothing the engine owns — so
  the same emitted module can be loaded by a Vite plugin and by a Turbopack loader. That is the fix CONCIV-206 wants.
- **A real anchor.** The compiler finds the lifted function by resolving an imported identifier and the `inject`
  call, not by matching a property name, so renaming a property cannot silently disable the feature.
- **An honest `ctx` for the page function.** At that point in the page's life there is no conciv: no rpc, no storage,
  no widget, and no options — the current implementation passes `{}` and the spike measured that a `console.error`
  there reaches nothing conciv can see. What can be real is `id` (so `experimental({id})` is no longer needed) and a
  `log` that writes where the host already drains it on register.

## What it costs

- It changes the API the current stack implements, so the compiler's anchor and the host's register step are reworked.
  The dependency-graph extraction (which module-level bindings travel with the lifted function) is unaffected — that
  work is needed whichever way the function is marked.
- design and tanstack migrate off `ctx.bundler` in the same change, and anything their hooks read from the engine has
  to become either build-time I/O or data the lift can carry. Design's stamping reads `keys`, `root`, `fs` and
  `react`; tanstack's reads `ctx.location.directory`. Both look like configuration rather than live engine state, but
  that must be read rather than assumed before this is planned.
- Pre-release, v0, no external users: `ctx.bundler` is deleted outright, with no shim.

## Decisions that were open, now settled

**`defineBundlerHook` is a function, and `ctx` carries `inject` and `transform`.** The hook is unplugin-shaped:
`ctx.transform`, `ctx.resolveId` and `ctx.load` are the bundler's own hooks, and `ctx.inject(fn)` is how a plugin
asks for `fn` to run in the page's own module graph. Anchoring on a marker type's import instead, with no call, was
rejected: it would carry no `ctx`, and `ctx` is the point.

**`enforce` decides the order of injected page code.** It could not before, because the order came from the engine's
plugin list and nothing sorted it — a config reorder and a rename both left it byte-identical, and the app-graph
order could disagree with the widget order in the same run. One place injects now
(`packages/unplugin/src/core/prelude.ts`), so that place sorts: `pre` before unset before `post`, ties broken by the
order the app's own config lists the plugins in. Both halves then follow one rule the author controls.

**A lifted hook may do build-time I/O and may not reach the engine.** It runs in the bundler's own process — a Vite
plugin, or a Turbopack loader worker — so `fs` is available to it, and the engine is not: a Turbopack loader has no
engine in its process, which is why `ctx.bundler` is inert there today. A lifted hook therefore closes over nothing
the engine owns, which is exactly what makes the same emitted module loadable from both. The readouts behind this
paragraph are in the measurement note named under Further notes.

## Further notes

The three paragraphs above are measured, not reasoned: a Turbopack loader reading a file off disk, two injecting
plugins' order read three times (as configured, with one flipped to `post`, and with the config entries reversed),
and a probe inside a Vite-optimized dependency racing the injected prelude. The readouts live with the branch that
carries the measurement.

## Out of scope

Ordering between two plugins that both inject; the engine's plugin model learning about lifted code (CONCIV-213);
anything about how the widget loads `setup`, which the current stack settles.
