# Solid hosts pre-bundle Ark, Zag and lucide

Rebuild plan for PR #1286 (`fix/host-prebundles-ark`). Do not reuse that branch.

## The problem (to re-measure, not trust)

On a Solid host (`e2e/vite-solid`), Vite serves `@ark-ui/solid`, its `@zag-js/*` machines and `lucide-solid` file by file. #1286 reported 977 requests to open the widget (372 raw zag, 122 raw ark, 101 raw lucide), against about 558 on a React host.

Why it happens (verified in `vite-plugin-solid@2.11.14`, `dist/esm/index.mjs:64-122`):

- In its `config` hook, `vite-plugin-solid` runs vitefu's `crawlFrameworkPkgs` with `isFrameworkPkgByJson: containsSolidField(exports)`. Every package that ships a `solid` export condition goes to `optimizeDeps.exclude`, because Vite's optimizer cannot compile Solid JSX.
- Ark, the Zag-backed kits and lucide-solid ship `.jsx` under `solid`, so they are excluded and served raw.
- On a React host the `solid` condition is not active, so the compiled `.js` builds are pre-bundled normally.

## Why #1286 is slop

- **The PR body describes a design the diff does not have.** The body says `unplugin-solid/rolldown` as an optional peer, and `vitest-config` changes. The diff instead finds the host's plugin by its name `'solid'`, clones it and rewraps its `transform` with a `.jsx` filter (`compileJsxOnly`), and re-runs vitefu itself (`readHostJsxPackages`) to feed `exclude`. There are no `vitest-config` changes.
- **It hijacks the host's own plugin object.** `vite-plugin-solid`'s `transform` depends on state set in its own `config`/`configResolved` hooks (`replaceDev`, `projectRoot`, solid options). Running a copy of `transform` inside the optimizer's rolldown, outside the Vite plugin pipeline, works by accident.
- **It duplicates `vite-plugin-solid`'s vitefu crawl** inside our unplugin.
- **It drops `@ark-ui/solid` from `SOLID_SINGLETONS` without a word**, although the singleton list is what keeps one Ark copy (two copies split the Solid/Ark context, and popovers render at 0,0; see the mount-externals build test).
- **It adds `vitefu` as a dependency** of `@conciv/unplugin` without approval.

## Correction (2026-12-02, from the implementing agent's measurements)

The cause is not vitefu's `exclude` on our hosts. On `e2e/vite-solid`, the resolved client `optimizeDeps.exclude` is only `['@conciv/app']`, and `@ark-ui/solid` is already dropped from `SOLID_SINGLETONS` there, because it does not resolve from the host root under pnpm.

The real cause is in Vite (`vite@8.3.5`):

- Under the `solid` condition, Ark and lucide resolve to `.jsx` entries. `OPTIMIZABLE_ENTRY_RE = /\.[cm]?[jt]s$/` makes the scanner skip them, so they are never pre-bundled.
- Zag is then served raw, because Vite does not discover imports made from raw `node_modules` files.

Adding only `optimizeDeps.extensions: ['.jsx']` and `unplugin-solid/rolldown` brings `e2e/vite-solid` from about 1026 requests to about 590, the React host's level, with 0 raw zag, Ark or lucide files.

So: **step 2 is the fix, and step 3 is dropped.** Step 4 stands: `@ark-ui/solid` stays a singleton on hosts that declare it, where it stays raw unless one-instance is proven. Upstream (step 1) has no fix: nothing in `vite-plugin-solid` 2.11.15–2.11.17, and the 3.x line targets Solid 2.

## The plan

1. **Upstream first** (standing rule: search upstream before patching):
   - Read `vite-plugin-solid`'s CHANGELOG for 2.11.15–2.11.17 and `3.0.0-next.*`, and its open and closed issues and PRs on pre-bundling Solid packages with the Rolldown optimizer.
   - If a released version pre-bundles `solid`-condition packages itself, the fix is a catalog bump: stop there.
2. **If upstream has nothing:** our unplugin adds the Solid compiler to the optimizer the library way. `unplugin-solid` (`unplugin-solid/rolldown`, already in the catalog at 2.0.0 and used by our own builds) goes into the client environment's `optimizeDeps.rolldownOptions.plugins`, with `optimizeDeps.extensions: ['.jsx']`.
   - Only when the host's resolved conditions include `solid`, and never in test mode.
   - `unplugin-solid` stays an **optional peer** of `@conciv/unplugin`. When it is missing (`ERR_MODULE_NOT_FOUND` only; rethrow anything else), log one line and change nothing.
   - **Ask the user before adding the peer.**
3. **Undo the exclusion.** Since `vite-plugin-solid` puts these packages in `exclude`, the unplugin moves the widget's Solid dependencies (`@ark-ui/solid`, `@zag-js/*` through Ark, `lucide-solid`) from `exclude` to `include`. Reuse the existing `dropIncludedFromExcludes` helper (`packages/unplugin/src/core/vite.ts`): no second vitefu crawl.
4. **The singletons.** `@ark-ui/solid` stays in `SOLID_SINGLETONS`, unless a pre-bundled Ark is proven to be one module instance for host and widget. Prove it: the mount-externals build test (`packages/app/test/unit/mount-impl.unit.test.ts`) stays green, and in `e2e/vite-solid` a plugin popover renders at its anchor, not at 0,0.
5. **Browser tests (`@internal/vitest-config`).** Apply the same optimizer setup only if a browser project still hits "new dependencies optimized, reloading" mid-run. Measure first; don't copy the setup by default.

## Measure (before and after, cold cache)

| host                                     | number                                                                 |
| ---------------------------------------- | ---------------------------------------------------------------------- |
| `e2e/vite-solid` widget open             | requests, raw `/node_modules/` requests, re-optimize count over 5 runs |
| `e2e/vite-react` widget open             | requests (must not change)                                             |
| `packages/frontend-defaults` `shell.e2e` | passes, no mid-run reload                                              |

Machine load skews timing, so requests are the firm number. Record the numbers in the PR body.

## Tests

- The existing `e2e/vite-solid` framework test (sign in, widget opens with no error) must pass.
- No request-count assertion in tests. The numbers go in the PR body.

## Done

- Changeset: `@conciv/unplugin`.
- The PR body matches the diff.
- Fallow audit is clean.

## Open questions for the user

- Approve `unplugin-solid` as an optional peer of `@conciv/unplugin` (step 2), if upstream has no fix?
