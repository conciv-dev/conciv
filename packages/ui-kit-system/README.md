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
- [src/scripts/README.md](./src/scripts/README.md): token CSS and contract-doc generation and drift check.
- Exports (`package.json`): `.` -> `./dist/ui-kit-system.js` (from `src/ui-kit-system.tsx`), `./agent` -> `./dist/agent.js` (from `src/agent.ts`), `./tokens.css` -> `./src/tokens.css` (generated), `./host.css` -> `./src/host.css`. No bin.
- [src/agent/](./src/agent/): ui-sdk's agent layer, ported (registry, marks, agent, history, stage). Each zag-backed kit component calls `defineAgent({machine, connect, actions, ...})` once at module level and `useAgent` in the component, which runs the machine, registers it and reports its changes with their source; a raw `<button>` uses `useAgent({agent: buttonAgent, props})`. `createAgent` gives `snapshot`, `act({steps})`, `query` and `subscribe`; the shell's `UiAgentHost` (`@internal/frontend-defaults`) answers the engine's `agent_*` tools with them.
- Generated docs: `docs/skin-anchors.md`, `docs/plugin-tokens.md`.
- Scripts: `gen:tokens` (`node src/scripts/gen-tokens.ts`), `gen:check` (`node src/scripts/check-tokens.ts`), `build` (`pnpm gen:tokens && tsdown`), `typecheck`, `publint`, `attw`, `test` (vitest; the agent journey in `test/e2e`).
- `uno.config.ts`: `presetConciv()` over `src`; `postcss.config.mjs`: `@unocss/postcss`.

## Invariants

- `build` runs `gen:tokens` before `tsdown` (`package.json`).
- The tsdown build emits ES only with the entry `ui-kit-system` (`tsdown.config.ts`), and keeps its dependencies (`@ark-ui/solid`, `lucide-solid`, `@tanstack/solid-hotkeys`, the `@solid-primitives/*` and the rest) and the `solid-js` peer external (tsdown's default).
- Stories and tests are excluded from emitted declarations (`tsconfig.build.json`).
- Committed `src/tokens.css` and `docs/*.md` must match the generator output (`gen:check`, see [src/scripts/README.md](./src/scripts/README.md)).

## Side Effects

- `tsdown` cleans and writes `dist/`; `gen:tokens` rewrites `src/tokens.css` and `docs/*.md`.

## Verification

- Run: `pnpm gen:check` and `pnpm typecheck` in the package, and `pnpm lint` at the repo root
