# Reading dev data out of a Solid host page — probe findings

Everything below was measured on 2026-12-28 against running pages, not read off docs. Probe scripts live in
`probe/` on this branch (`chore/solid-probe`); fixtures are `e2e/vite-solid/src/ProbeTree.tsx` (v1) and
`/tmp/solid-probe/v2` (v2, solid-js 2.0.6 + @solidjs/vite-plugin 3.0.1).

Scope: devtools only. Nothing ships in the user's production bundle, so "no introspection in a prod build" is
not a constraint on the design — it only bounds where the feature is offered.

## What Solid exposes, by version

|                    | Solid 1.9.20                                                                                                    | Solid 2.0.6                                                                                                |
| ------------------ | --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Dev handle         | `DEV = {hooks, writeSignal, registerGraph}`                                                                     | `DEV = {hooks, getChildren, getSignals, getParent, getSources, getObservers, setSignal, report, guideUrl}` |
| Hooks              | `afterCreateOwner`, `afterUpdate`, `afterCreateSignal`, `afterRegisterGraph` (types declare only the first two) | `onOwner`, `onGraph`                                                                                       |
| Observability      | none                                                                                                            | `OBSERVE = {diagnostics, records, attribution, server, exclude, include, isExcluded, ownerPath}`           |
| Component identity | `devComponent` computation: `.name` from `Comp.name`, `.component`, `.props`                                    | owner `_name` (`<App>`, `<Panel>`), `_component`                                                           |
| Source location    | none in the runtime                                                                                             | `_loc` (`src/main.jsx:24:7`) on 23 of 41 owners, no extra transform                                        |
| Element link       | none; only `owner.value` holding a Node                                                                         | `_devElement` on owners, plus element-shaped `_name` (`li.data-probe-row`)                                 |
| Write a value      | `DEV.writeSignal(signal, value)`                                                                                | `DEV.setSignal`                                                                                            |
| Global hook        | none (`globalThis.Solid$$` is a bare boolean)                                                                   | none                                                                                                       |
| Prod build         | `DEV === undefined`, `IS_DEV === false`                                                                         | same shape (`__DEV__` folds out)                                                                           |

Neither version ships a global devtools hook. That is the whole difference from React: bippy pre-installs
`__REACT_DEVTOOLS_GLOBAL_HOOK__` and needs nothing from the app. For Solid the handle has to come from the
host's own module instance.

## Method A — runtime handle through the host's module instance

The injected module imports the host's `solid-js` and publishes `DEV` plus a few helpers. This is what
`@solid-devtools/debugger/setup.ts` does (`globalThis.SolidDevtools$$`, owners buffered through
`afterCreateOwner`).

Measured, v1, early attach (module script before the app's):

- 38 owners captured, 1 root, 6 components with names and prop keys
- 3 signals with live values through `owner.sourceMap`
- `DEV.writeSignal(countSignal, 4242)` → the button text became `Count is 4242`
- `afterUpdate` fired on interaction

Measured, v1, **late attach with zero cooperation from the page** — this is the finding that matters:

- `import('/node_modules/.vite/deps/solid-js.js?v=f701c629')`, URL discovered from
  `performance.getEntriesByType('resource')`, returns the _same_ instance the app runs on
- at attach time 0 owners are visible, as the docs warn
- after **one** interaction, climbing `.owner` from the single new owner reaches the true root
  (`rootIsTop: true`), and walking `.owned` back down recovers the whole pre-existing tree:
  6 components, 13 element mappings

So on a Vite host, no build plugin, no import, no cooperation — one reactive event is the whole price.
Measured on Solid 2 too: 41-node tree, `<App> <Panel> <RowList> <For> <Row>`, 23 source locations,
`OBSERVE.ownerPath` → `['<App>','<Panel>','<RowList>','effect','effect']`.

Upsides: the real graph, both versions, nothing in the user's source, no transform, and writes work
(`writeSignal` / `setSignal`) so an override feature comes free.

Downsides, each measured unless marked:

- Dev build only. In prod `DEV` is `undefined`, and the dep chunk does not even exist as a separate module.
- Vite only, for the no-cooperation path: the trick is a module URL the dev server serves. On webpack,
  rspack and Next the host's Solid is bundled into a chunk with no importable URL, so the handle has to come
  from the module we already inject into the host graph (`.conciv/widget-client.<port>.gen.js` as a global
  entry; `nextjs/widget.ts`). _Reasoned from the bundler hooks, not yet probed._
- Late attach needs one owner creation before anything is visible. An agent acting on the page supplies that;
  a passive "open the panel and look" does not.
- `For`/`Index` rows are created with `createRoot`, which does **not** push into `owner.owned`, so a pure
  downward walk misses list items. Measured: `Row` showed up in the climb but not in the down-walk; locating a
  row resolved to `RowList`/`For`, while static components resolved exactly (`title → Panel`,
  `counter → App`). Fix is to union the captured-owner list with the walk.
- **Correction, measured 2026-12-28 in the package's own browser venue with HMR on (the default):** not one
  component owner holds a Node in `owner.value`. `vite-plugin-solid` runs solid-refresh, which wraps every
  component so its value is a memo function — 8 of 8 components read `value=function`. The probe numbers below
  were taken with `hot: false`, which is _not_ how a user's dev host runs. So on a real v1 host the element map
  cannot come from component values at all: it comes from the Nodes held by the anonymous render-effect owners,
  with components attributed from those. A component's presence in the tree must therefore never depend on owning
  a Node.
- v1 element mapping must never call an accessor: 9 of the component owners hold a function in `.value`, and
  solid-devtools' own notes say reading it early causes side effects. Static elements map fine from Nodes
  already in `.value`.
- v1 gives no source locations and no signal names (`name: null` for every signal). v2 gives both.
- Component names in v1 are `Comp.name`, and `vite-plugin-solid`'s HMR wrapper prefixes them
  (`[solid-refresh]Panel`); clean under `hot: false`. Strip the prefix.
- Two Solid instances in one page is fine: with the conciv widget mounted in the host, the probe saw only the
  host's 6 components. Separate dep graph, separate `DEV`. Measured.

## Method B — depend on `@solid-devtools/debugger`

Upsides: v1 is done and battle-tested — owner classification, props proxies, store `unwrap`, locator, the
`afterCreateSignal` unowned-signal registry, and a documented list of traps.

Downsides: pinned `solid-js ^1.9.0` at 0.28.1 (Jul 2025) with no public v2 work, so it covers one of the two
versions we need; it owns a global contract (`SolidDevtools$$`) and a frontend protocol we do not want; and
its core is exactly method A, which the probe shows is ~60 lines for our purposes. Read it for the traps,
don't depend on it.

## Method C — compile-time transform

Upsides: the only way to get names and locations in v1, survives minification, and is how v2 itself does it
(`componentNames` emits `createComponent(Home, props, "Home")`).

Downsides: it rewrites the user's code, needs a babel/vite plugin per bundler, and for v2 it is redundant —
`_loc` and `_name` were already there with the stock plugin.

## Recommendation

Method A, v2-first, with v1 as the degraded tier: same façade, two adapters. v2 returns names, locations, an
element link (`_devElement`), diagnostics and `ownerPath`; v1 returns a named component tree, props, signal
values, writes, and element mapping that is exact for static components and one level coarse inside lists.
No method C for v1 beyond stripping the HMR prefix, and no dependency on B.
