# Reading a Solid host's dev data from the page plugin

Design doc. Evidence for every claim marked _measured_ is in `docs/specs/solid-dev-data-probe.md` and the
scripts under `probe/` on this branch.

## Intent

The page plugin reads the host page's React tree through bippy (`src/react.ts`, contract
`ReactTree` = `conciv.page.react`). A host written in Solid gets nothing today. This adds the same
capability for Solid hosts: the component tree, a component for a given element with its source location,
props and signal values, and writing a value back.

Why now: Solid hosts are a first-class target for conciv, and Solid 2.0.6 shipped a dev surface built for
exactly this, so the expensive half of the work is already done upstream.

## Goals

- A Solid host's component tree, element to component, props, signal and store values, and a live write.
- Solid 1 and Solid 2 both supported, chosen at runtime.
- Nothing loads, and nothing costs, on a host that has no Solid.
- The host's Solid and the widget's own Solid are never confused.

## Non-goals

- Production hosts. This is devtools; `DEV` is `undefined` in a prod build (_measured_) and we are not shipping
  anything into a user's production bundle.
- webpack, rspack and Next hosts. Vite only, by decision — Solid's own stack is Vite, and no e2e Solid host is
  anything else.
- A devtools UI, a panel, or a protocol. This feeds the page plugin's existing tools.
- Source-location support on Solid 1. It has none in the runtime and we are not adding a transform for it.

## Anti-goals

- Anything that makes a Solid host behave differently because conciv is attached. In particular: never call a
  signal accessor to find an element — Solid 1's only element route is `owner.value`, and reading it early
  fires effects (solid-devtools' own documented trap).
- A static `import 'solid-js'` anywhere in this code. The page plugin is bundled into the widget, so such an
  import binds the _widget's_ Solid, which is precisely the confusion to avoid.

## Constraints

- With HMR on — which is every default `vite-plugin-solid` dev host — solid-refresh wraps each component and its
  `owner.value` is a memo function, never a Node (measured: 8 of 8). The v1 element map comes from the Nodes the
  anonymous render-effect owners hold, and components are attributed from those, so a component's place in the
  tree must not depend on owning a Node.

- Solid exposes no global devtools hook in either version (_measured_). The handle is the host's own module
  instance, reached on Vite by importing the dep URL the dev server already served, discovered from
  `performance.getEntriesByType('resource')` (_measured_: `/node_modules/.vite/deps/solid-js.js?v=f701c629`,
  same instance as the app).
- A late attach sees zero owners until the next owner is created. After one interaction, Solid 1 recovers the
  whole pre-existing tree by climbing `.owner` to the root and walking `.owned` down (_measured_: root
  reached, 6 components, 13 element mappings). The page plugin acts on pages, so an action supplies the event;
  a purely passive read may show nothing until the host does something.
- `For`/`Index` rows are created with `createRoot`, which does not push into `owner.owned` (_measured_: a row
  owner appeared in the climb but not in the downward walk), so the tree is the union of the walk and the
  captured owners.
- Solid 1 component names come from `Comp.name` and `vite-plugin-solid`'s HMR wrapper prefixes them
  `[solid-refresh]` (_measured_); strip it.

## Approaches considered

1. **Runtime handle through the host's module instance** — chosen. Proven on both versions by probe, no
   transform, no host cooperation on Vite, and writes come free (`DEV.writeSignal` / `DEV.setSignal`;
   _measured_: a write changed the rendered button text).
2. **Depend on `@solid-devtools/debugger`** — rejected. Pinned `solid-js ^1.9.0` at 0.28.1 (Jul 2025), no
   public v2 work, so it covers one of the two versions we need, and it brings a global contract
   (`SolidDevtools$$`) and a frontend protocol we do not want. Its `setup.ts` is approach 1 in ~60 lines; we
   read it for its trap list instead.
3. **Compile-time transform** — rejected. Redundant on v2, which already emits `_loc` and `_name` under the
   stock plugin (_measured_: 23 of 41 owners carried a file:line:col), and on v1 it would rewrite the user's
   code to buy names we can live without.

## Shape

A folder, `packages/plugins/page/src/solid/`, loaded only when a Solid host is detected:

- `detect.ts` — is this a Solid host, and which major? `globalThis.Solid$$ === true` says the host runs a dev
  Solid; our own widget never sets it (_measured_: zero occurrences in `packages/app/dist`, and prod
  `solid.js` makes no `globalThis` write). The dep URL comes from the resource list. The major is decided by
  capability, not by a version string: `DEV.getChildren` present means v2, `DEV.writeSignal` present means v1.
- `attach.ts` — imports the discovered URL, installs hooks (`afterCreateOwner` on v1, `onOwner` on v2) into a
  buffer, and hands the module object to an adapter. Nothing here imports `solid-js` statically; the module
  arrives as a value, which is what keeps the widget's own Solid out of the picture.
- `adapter-v1.ts` — tree from captured owners unioned with the `.owned` walk; components are the computations
  `devComponent` created (`.name`, `.component`, `.props`); signals and stores from `owner.sourceMap`;
  element map built only from Nodes already sitting in `owner.value`; writes through `DEV.writeSignal`.
- `adapter-v2.ts` — tree from `getChildren`/`getParent`; element map from `_devElement`; names and locations
  from `_name`/`_loc`; `OBSERVE.ownerPath` for the trail; writes through `DEV.setSignal`.
- `index.ts` — the lazy entry the client imports once detection passes.

The contract is a sibling of `ReactTree` in `@conciv/frontend-plugin-api/page`, `SolidTree` =
`conciv.page.solid`, with the members the page tools already need: the tree, `describe`, `locate`, `inspect`
and a write. A tool asks for whichever contract the page provides; neither is required.

## What each tier delivers

|                           | Solid 1                                                                                              | Solid 2                                |
| ------------------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------- |
| component tree with names | yes                                                                                                  | yes, plus element-level and memo names |
| element → component       | exact for static components, one level coarse inside `For` (_measured_: a row resolved to `RowList`) | exact, `<Row>` at 0 hops (_measured_)  |
| source location           | none                                                                                                 | `_loc`, file:line:col                  |
| props                     | yes (keys and values)                                                                                | yes                                    |
| signal / store values     | yes, names are `null`                                                                                | yes, named                             |
| write a value             | `DEV.writeSignal`                                                                                    | `DEV.setSignal`                        |
| diagnostics               | none                                                                                                 | `OBSERVE.diagnostics`, free            |

## Left to the builder

- Where detection runs in `src/client.ts` so a React host pays nothing: the Solid folder must be a dynamic
  import behind the detect call, and the mount-externals build test should keep it out of the eager chunk.
- Whether `SolidTree` and `ReactTree` share any types (`LocateResult`, `RawFrame` are already shared).
- The e2e: `e2e/vite-solid` is the natural host, and the probe fixture (`src/ProbeTree.tsx` on this branch) is
  the natural tree to assert against. A Solid 2 host app does not exist yet and would need adding for the v2
  tier's own e2e.
