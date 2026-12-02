# The page plugin is internal; its contract is `@conciv/protocol/page`

Ruled by the maintainer on 2026-12-02. The page plugin is a built-in, like the terminal (`@internal/plugin-terminal`), and opencode's built-ins, which are not npm packages either. Only its rpc contract is public.

## Why

- Config selects a built-in by its id, `['conciv.page', options]`. This is the same rule as opencode: `_ref/opencode/packages/core/src/plugin/supervisor.ts:25-49` and our copy, `packages/backend-app-api/src/core/plugin/supervisor.ts:53-58`. A package name means "load this package as one more plugin".
- Because the built-in also ships as `@conciv/plugin-page`, a user can write `['@conciv/plugin-page', options]`. The engine then loads a second copy, drops it with `Duplicate plugin ID: conciv.page`, and the options are lost. Once the plugin is not on npm, there is one name, `conciv.page`, and this cannot happen.
- Published packages need only the contract:
  - `@conciv/plugin-design` (`src`, `import {Definition as PageDefinition} from '@conciv/plugin-page/rpc'`) and `@conciv/plugin-tanstack` (the same import) call page tools through it.
  - `@conciv/app` (`./builtins`) and `@conciv/backend` (`./engine-builtins`) only list the built-in. Once it is internal, they inline it, as `@conciv/app` inlines the terminal.
  - Every other user is a test (`./test-utils`: whiteboard, recorder, terminal, reference, site): dev-only, which a private package serves.

## The rule this plan holds

There is ONE contract, in `@conciv/protocol/page`. `@internal/plugin-page` implements it and imports it from there. It never keeps a copy, a re-export or a second schema. Design, tanstack and any outside plugin import the same module. `git grep -n "Definition" packages/plugins/page/src` shows only imports from `@conciv/protocol/page`.

## Steps

1. **Investigate, then report before moving anything.** For `packages/plugins/page/src/rpc.ts` (657 lines), list every import and what it pulls in, with file:line:
   - `element-capture-types.ts`, `page-types.ts`;
   - `errors/errors.ts` (`pageErrors`), because the contract's errors come from the catalog;
   - `@conciv/protocol/schema/rpc`, `schema/browser-tab`, `SourceLocSchema`.

   Sort them into two groups: the contract (schemas, constants, error definitions the contract declares) and the plugin (everything else). Check that `@conciv/protocol` can take the contract part without a dependency loop (`conciv-publish check-dependency-loops`). The page error catalog may need to move to `@conciv/errors` as `pageErrors`, the way `widgetErrors` lives there; say which, with the reason.

2. **`@conciv/protocol/page`.** Move the contract part there as a new subpath (`package.json` `exports`, the `tsdown.config.ts` entry). The name follows `@conciv/protocol/widget` and `@conciv/protocol/simulation`.
3. **`@internal/plugin-page`.**
   - Rename the package and set `private: true`.
   - The plugin imports its contract from `@conciv/protocol/page`.
   - Delete `./rpc` from its exports. Keep `./builtins`, `./engine-builtins`, `./client`, `./renderer` and `./test-utils` only if a workspace package still imports them.
   - Exports point at `src` as for every `@internal/*` package. Do not do this for the parts that are built: the UnoCSS `build:css` sheet and the `experimental()` browser bundle. For those, follow `@internal/plugin-terminal`'s `package.json` and build exactly.
4. **Inlining.**
   - `@conciv/app` and `@conciv/backend` bundle `@internal/plugin-page` through tsdown's `deps.alwaysBundle` (or Vite for the widget bundle). Do it the way `@conciv/app` already takes `@internal/plugin-terminal`. Read that path first and copy its mechanism; do not invent a second one.
   - Check the backend's dist has no `@internal/` import left (`publint`/`attw` via `pnpm release:check`).
   - Check that the mount-externals build test (`packages/app/test/unit/mount-impl.unit.test.ts`) still passes, so Solid/Ark are not bundled twice.
5. **Every importer.** Move every import:
   - `@conciv/plugin-page/rpc` becomes `@conciv/protocol/page`: design, tanstack, and any other place `git grep` finds.
   - `@conciv/plugin-page/...` becomes `@internal/plugin-page/...` in workspace dev dependencies.
   - Update `KIT_BUILT_INS` (`packages/publish/src/workspace-imports.ts:16`), `guards.ts:107`, `.fallowrc.json` and `node-floor.ts:14-17`.
6. **Docs and npm.**
   - Remove `@conciv/plugin-page` from `apps/site/content/docs/api-reference.mdx:37` and `contributing/packages.mdx:65`.
   - The site page that documents page tools names `conciv.page` as the config name and `@conciv/protocol/page` as the contract.
   - Update the READMEs in `packages/plugins/page`, `packages/protocol` and `packages/publish`.
   - The npm package `@conciv/plugin-page` is deprecated after the release: `npm deprecate` with a message naming `conciv.page` and `@conciv/protocol/page`. That is the maintainer's step, since publishing is CI-only. The PR body says so; no agent runs it.
7. **Gates.**
   - `turbo run test --filter=` for every touched package.
   - `pnpm release:check`.
   - `conciv-publish check-dependency-loops`.
   - `check-changesets --require-coverage`. Changesets name `@conciv/protocol`, `@conciv/app`, `@conciv/backend`, `@conciv/plugin-design` and `@conciv/plugin-tanstack`, never the private package.
   - Fallow.

## Done

- `git grep -n "@conciv/plugin-page" -- ':!CHANGELOG.md' ':!docs/specs'` is empty.
- `packages/plugins/page/package.json` is `@internal/plugin-page`, `private: true`.
- The page rpc contract is defined once, in `@conciv/protocol/page`. The plugin, design and tanstack all import it from there.
- `@conciv/app` and `@conciv/backend` dists import no `@internal/*`.
- Config docs name the built-in only as `conciv.page`.

## Order

This plan is independent of the site playground rebuild (#1291), whose config already uses `conciv.page`. Start it after #1291 step 1 lands, so the two do not edit `packages/plugins/page` at the same time.
