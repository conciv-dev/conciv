# @conciv/ui-kit-system

The conciv design system: SolidJS primitives (Button plus Ark-UI-based Collapsible,
HoverCard, ScrollArea, Combobox, Progress) styled with the shared UnoCSS preset, so every
surface looks and behaves identically. Most components are viewable in Storybook.

The skin system and tokens are described in [src/README.md](./src/README.md).

Part of [conciv](https://github.com/conciv-dev/conciv). It ships as a dependency of the
umbrella package; install that:

```sh
npm install -D @conciv/it
```

## Interface

- [src/README.md](./src/README.md): components, skins, tokens and helpers.
- Exports (`package.json`): `.` -> `./dist/ui-kit-system.js` (from `src/index.tsx`), `./agent` -> `./dist/agent.js` (from `src/agent.ts`), `./tokens.css` -> `./src/tokens.css`, `./host.css` -> `./src/host.css`. No bin.
- [src/agent/](./src/agent/): ui-sdk's agent layer, ported (registry, marks, agent, history, stage). Each zag-backed kit component passes its zag package to `useMachine({machine: select, props, agent: {actions: ['setValue'], closed: true}})` (`agent` is ui-sdk's agent key, left out when ui-sdk's component has none) and builds its api with `select.connect(service, normalizeProps)`; useMachine runs the machine, registers it and reports its changes with their source. A raw `<button>` uses `useMachine({machine: button, props})` with the `button` package from `@conciv/ui-kit-system/agent`. The package a component passes carries its anatomy read once, as `described` (`src/agent/anatomy.ts`: the scope name and the selector for every part): a kit component wraps its zag package in a module constant that holds the reading (`const menuMachine = {...menu, described: describeAnatomy(menu.anatomy.build())}`) and the kit's own machine packages export theirs, so `anatomy.build()` runs once per component kind, when its module loads, and never per mount — rebuilding it per mount cost 64µs for a menu's fifteen parts, each name through three regular expressions. A definition that brings no reading is read on every mount, which is the price of a machine package the kit does not own. `createAgent` gives `snapshot`, `act({steps})`, `query` and `subscribe`; the shell's `UiAgentHost` (`@internal/frontend-defaults`) answers the engine's `agent_*` tools with them. The marks an app puts in its DOM are `data-agent-confirm="<sentence>"` (every step inside the region asks the person), `data-agent-confirm-on="<actions>"` beside it (that region asks only for the named actions, space separated, so a region can guard the step that sends without guarding the typing), `data-agent-hidden` and `data-agent-secret`.
- Scripts: `build` (`tsdown`), `typecheck`, `publint`, `attw`, `test` (vitest; the agent journey in `test/e2e`).
- `uno.config.ts`: `presetConciv()` over `src`; `postcss.config.mjs`: `@unocss/postcss`.

## Invariants

- The tsdown build emits ES only with the entry `ui-kit-system` (`tsdown.config.ts`), and keeps its dependencies (`@ark-ui/solid`, `lucide-solid`, `@tanstack/solid-hotkeys`, the `@solid-primitives/*` and the rest) and the `solid-js` peer external (tsdown's default).
- Stories and tests are excluded from emitted declarations (`tsconfig.build.json`).

## Side Effects

- `tsdown` cleans and writes `dist/`.

## Verification

- Run: `pnpm typecheck` in the package, and `pnpm lint` at the repo root
