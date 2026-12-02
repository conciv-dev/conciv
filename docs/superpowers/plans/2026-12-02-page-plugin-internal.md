# The page plugin is internal; its contract is `@conciv/protocol/page`

Ruled by the maintainer on 2026-12-02. The page plugin is a built-in, like the terminal (`@internal/plugin-terminal`). Only its rpc contract is public. Revised 2026-12-03 after a Codex review against main at `504cb0dd51` (#1332): the first version had stale facts (`KIT_BUILT_INS` no longer exists; "exports point at `src`" is wrong for page; the pending changesets and packed locks were missed; the duplicate-load claim was reversed). Every fact below was checked against that commit.

## Why

- Config selects a built-in by its id, `['conciv.page', options]` (`packages/backend-app-api/src/core/plugin/supervisor.ts:53-62` selects by id, `:103-110` applies options by exact id). A package name means "load this package as one more plugin".
- `@conciv/backend` registers page as a post built-in (`packages/backend/src/start.ts:12`, `backend-defaults/src/engine/runtime/plugin-runtime.ts:256`), and loaded packages are ordered before post built-ins (`supervisor.ts:113-129`). So `['@conciv/plugin-page', options]` loads an npm copy that can win, and the built-in is reported as the duplicate. Making the plugin private stops new copies being published; versions already on npm stay installable. The supported configuration id is `conciv.page`, and the docs say so. Refusing a legacy package by name is a separate decision, not part of this plan.
- Published packages need only the contract: `@conciv/plugin-design` (`src/check/page.ts:44`, `operate` and `hmr.wait`) and `@conciv/plugin-tanstack` (`src/tools.ts:110`, `operate`) call page through `Definition`. Both already depend on `@conciv/protocol`.

## The rule

There is one wire definition, in `@conciv/protocol/page`. The plugin implements it and imports it from there: no copy, no re-export, no second schema. The page error catalog (`errors/errors.ts`, with the root errors from #1332) stays private in the plugin: `Definition` declares its own `unavailable`, `tab_gone` and `failed`, and `pageErrors` is used only by two helper throws (`rpc.ts:644-653`). Moving it to `@conciv/errors` would add public error API.

## Steps (one PR)

1. **`@conciv/protocol/page`.** Move the single schema closure that `Definition` reaches (`Command → Work → Action` from the operations table, the result and capture schemas, file codecs, queue, symbolication and grab payloads) into protocol, with an explicit export list. Use relative imports for protocol's own `schema/rpc`, `schema/browser-tab` and `SourceLocSchema`. Split `element-capture-types.ts` and `page-types.ts` at the wire boundary: UI assembly, queue timing and stop policy, grab-link helpers, permission lookup, tool-name helpers and notice formatting stay in the plugin. No reflexive `Page` namespace export. The new subpath follows `@conciv/protocol/simulation` (`package.json` `exports` and `tsdown.config.ts` entry).
2. **Rename in place to `@internal/plugin-page`, `private: true`.**
   - Keep the exports that have callers: `.` (the engine kit reads `exports['.'].import`, `packages/engine-kit/src/plugin-directory.ts:40`, and TanStack's integration test imports it), `./engine-builtins`, `./builtins`, `./test-utils`, plus the manifest export where needed. Delete `./rpc`, `./client` and `./renderer` (no workspace importers).
   - Keep the build as it is: `build:css && tsdown`, compiled JS, the generated CSS import. Do not switch exports to `src`. If tsdown entries are pruned, check the `sideEffects` path for `operations.js` still matches.
3. **App and backend take it at build time.**
   - `@conciv/app` and `@conciv/backend` move the page edge from `dependencies` to `devDependencies` (`packages/app/package.json:55`, `packages/backend/package.json:47`), so turbo still builds it and the public-dependency release guard passes.
   - App: its mount and widget JS come from Vite (`vite.config.ts:29`); bundle the page built-ins there and delete the mount allow-through for `@conciv/plugin-page/builtins`. Keep the shared Solid, Ark and Effect externals; the mount-externals test (`packages/app/test/unit/mount-impl.unit.test.ts`) must pass.
   - Backend: bundle the page engine entry with tsdown `deps.alwaysBundle`, keeping shared runtime deps external. Audit every bare import left in the emitted backend JS and declare each surviving external directly (e.g. the backend plugin API in `page.ts`, Effect and evlog in `connection.ts`, trace-mapping in `symbolicate.ts`). No `@internal/` import may remain.
4. **Importers.** Design and TanStack import `Definition` from `@conciv/protocol/page`; design drops its page edge, TanStack keeps a private page edge in `devDependencies` for its real-engine tests. Recorder, terminal and whiteboard rename their test-only edges and fixture strings. Site: `apps/site/playground-shell/served-plugins.ts` uses `@conciv/protocol/page`, `start-playground.ts` uses `@internal/plugin-page/builtins`. Reference drops its old page edge.
5. **Repo checks.** Remove the four old entries from `packages/publish/src/node-floor.ts`'s published-only exclusion list; remove the public-package listing for page in `.fallowrc.json` and recheck its unused-dependency suppression; fix the stale `KIT_BUILT_INS` sentence in `packages/publish/src/README.md:26` (built-ins are found by `conciv.builtin` in `workspace-imports.ts:202-207`). `guards.ts` needs no change.
6. **Changesets and locks.**
   - Six pending changesets name `@conciv/plugin-page` (`closed-panel-agent-nudge`, `lazy-plugin-cards`, `node-22-19-minimum`, `page-root-option`, `picker-escape-keeps-the-panel`, `side-effects-false`). Retarget each to the published package that ships the change (`@conciv/app` for the widget, `@conciv/backend` for the engine), keeping the release notes, and fix the old name in `node-22-19-minimum`'s prose. Add one changeset for this move naming published packages only.
   - Regenerate the root `pnpm-lock.yaml` and both packed fixture locks through the existing Packed workflow (`.github/workflows/packed.yml`).
7. **Docs.** Remove the npm listing (`apps/site/content/docs/api-reference.mdx:37`), relabel `contributing/packages.mdx:65`. The page-control guide shows `plugins: [['conciv.page', {root: '#preview'}]]` and links the contract. Update the READMEs (page, protocol, publish, packages index, app, backend source), `AGENTS.md` (`:38`, `:304`) and the conciv-develop tool-contract reference (`packages/skills/skills/conciv-develop/references/tool-contract.md:145`). Leave changelogs, historical plans and deliberate fixture strings.
8. **npm.** After the release, the maintainer runs `npm deprecate @conciv/plugin-page` naming `conciv.page` and `@conciv/protocol/page`. No agent runs it; the PR body says so.

## Gates

- typecheck and test with `--filter=...<pkg>` for page, protocol, app, backend, design, tanstack, recorder, terminal, whiteboard, site, reference and publish; explicit builds for backend, protocol and design (no `test` script).
- `pnpm release:check`, `conciv-publish check-dependency-loops`, `check-changesets --require-coverage --base origin/main`, fallow.
- The packed CI host suites and the Node-floor install, for what publishers get.
- The shipped engine lists the `conciv.page` built-in, and the widget receives the configured `root` through the plugin list (#1332's root journeys stay green).

## Done

- Active code, manifests, fixture loader strings, pending changesets and locks no longer name `@conciv/plugin-page` (changelogs, historical plans and deliberate fixtures excepted).
- One `Definition` declaration, in `@conciv/protocol/page`; the plugin, design, TanStack and site import it from there.
- `@conciv/app` and `@conciv/backend` dists import no `@internal/*`, and their runtime dependencies are declared.

## Order

#1332 (step 1 of the site playground plan) is merged, so this starts from main. The site playground branch rebases on it afterwards.
