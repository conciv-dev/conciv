# @conciv/solid-diffs

SolidJS wrappers around @pierre/diffs: thin Solid components over the framework-agnostic FileDiff / File web-component renderers (highlighted diffs + code, and code streamed in as it arrives), reusable across the conciv UI.

Part of [conciv](https://github.com/conciv-dev/conciv).

## Interface

- [src/README.md](./src/README.md): the components and the highlighter preload.
- `exports["."]` -> `./dist/solid-diffs.js` + `./dist/solid-diffs.d.ts`; `files: ["dist"]`; peer `solid-js`; deps `@pierre/diffs` 1.6.2, `@tanstack/solid-pacer` (`package.json`).
- `vite.config.ts`: the library build of `src/solid-diffs.tsx` with `vite-plugin-solid`; `tsdown.config.ts` writes only its declarations.
- Scripts: `build` (`tsdown && vite build`), `typecheck`, `publint`, `attw` (`--profile esm-only`). No `test` script.

## Invariants

- `vite.config.ts` (the library build; `tsdown` writes only the declarations) keeps `@pierre/diffs`, `solid-js` and `@tanstack/solid-pacer` external, because they are its dependencies and peer (read from `package.json`); no worker is bundled, `@pierre/diffs` highlights on the page.
- `tsconfig.build.json` emits declarations only, excluding `*.stories.*`, `fixtures.*` and `*.test.*`.

## Side Effects

- `build` writes `dist/`. Runtime effects (DOM rendering, the shared highlighter) are in [src/README.md](./src/README.md#side-effects).

## Verification

- Run: `pnpm exec turbo run build typecheck --filter=@conciv/solid-diffs` from the repo root
