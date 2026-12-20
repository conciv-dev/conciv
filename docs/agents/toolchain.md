# Toolchain

- pnpm (exact version pinned in root `package.json` `packageManager`), Node >= 26. Monorepo orchestrated by turbo.
- `intent list` needs `pnpm install` to have run in the tree you invoke it from. Intent discovers skills by
  resolving each workspace package's dependencies; in a git worktree with no `node_modules` of its own, Node
  resolution escapes upward into the MAIN checkout's `node_modules` and finds only what is hoisted there
  (`fallow`, `@conciv/skills`). The result is a list showing `fallow` alone and every other entry reported as
  "declared in intent.skills but was not discovered" — and `@conciv/*` resolved from the main checkout is
  additionally mismatched, because its `packageRoot` falls outside this root's workspace globs so it is typed
  `npm` and the `workspace:` matcher misses it. `load` does not apply that kind check, so it keeps working and
  masks the problem. `pnpm install` in the worktree is the whole fix; nothing in `intent.skills` needs changing.
- Local turbo runs default to 50% concurrency (`turbo.json`) so builds don't saturate the workstation;
  CI re-uncaps with `TURBO_CONCURRENCY=100%` per workflow. Agent/background gate runs use
  `TURBO_CONCURRENCY=70%` and are not niced.
- Build: `pnpm build`. Typecheck: `pnpm typecheck`. Test: `pnpm test`. Lint: `pnpm lint` / `pnpm lint:fix`
  (oxlint). Format: `pnpm format` (check) / `pnpm format:fix` (oxfmt). Both: `turbo run quality` /
  `turbo run quality:fix`.
- Libraries build with tsdown: each has one small
  `tsdown.config.ts` (entry, platform, tsconfig, `dts`; `fixedExtension: false` on a node build, so its files keep the
  `.js` names `exports` points at; no source or declaration maps; `unbundle: true` for a
  library with several entries, so no hashed `.d.ts` chunk sits outside `exports`; Solid libraries add
  `unplugin-solid/rolldown`). Types come from tsdown's `dts` (rolldown-plugin-dts, tsgo on TS 7); no `tsc` in a build
  script. Externals are tsdown's defaults (`dependencies` and `peerDependencies` stay external); an exception goes
  through tsdown's `deps` (`alwaysBundle`, `neverBundle`, `onlyImport`), never a hand-written list. A library that
  bundles dependencies on purpose builds its JS bundled and its declarations in a second `dts: {dtsOnly: true}` config.
- Entries follow antfu's layout: the `.` export is `src/index.ts`, and each subpath `./x` is `src/x.ts` (internals
  live in folders). `exports: true` makes tsdown write `package.json` `exports` from the entries on every build, so
  never edit a tsdown-built package's exports map by hand: change the entries and rebuild. An entry that is not an
  export (a worker, a bin, a child process) goes in `exports.exclude`; what tsdown does not build goes in
  `exports.customExports` (a `browser`, `edge-light` or `solid` condition, the Vite-built `./plugin-experimental`, CSS
  served from `src`). The four packages whose JavaScript Vite builds (`@conciv/app`, `solid-diffs`, `ui-kit-chat`,
  `ui-kit-terminal`) keep a hand-written map. Each export is a plain path to the `.js` file; its types are the `.d.ts`
  beside it.
  A plugin's UnoCSS sheet is generated before tsdown, by its `build:css` script: `scripts/build-css.ts` is one line,
  `console.log(await buildPluginSheet(import.meta.url))` (`@internal/uno-preset/build-shadow-css`), which runs
  `pluginSheetConfig` over the plugin's `src` and
  writes `src/.generated/css.ts` (`export default "<css>"`, gitignored); `build` runs `build:css` first, the browser
  part imports `./.generated/css.js`, and the turbo `build:css` task (outputs `src/.generated/**`, also a `build`
  output) runs before `typecheck`. The script runs on Node 22.18+ type stripping, so it stays erasable-only TS. The three kits that use Vite's inline imports (`?worker&inline`, `.css?inline`, the
  `.woff2?inline` fonts) build their JS with Vite in their own `vite.config.ts` (ui-kit-chat, solid-diffs,
  ui-kit-terminal; `tsdown` writes only their declarations, then `vite build`), so their dist holds the worker, CSS and
  fonts itself: Next.js and other non-Vite hosts bundle these kits too.
- Vite builds only app bundles, each from its own config next to the app code, run after `tsdown` in the `build`
  script: `@conciv/app` (`vite.config.ts`: the `mount` bundle and the widget bundle; `tsdown` writes `mount.d.ts`),
  `@internal/frontend-defaults` (the standalone shell), and the `./plugin-experimental` bundle `experimental()` builds
  in recorder, tanstack, test-runner and whiteboard.
- Lint and format are turbo ROOT tasks (`//#lint`, `//#format`, `//#quality` in `turbo.json`), as Turborepo's
  Oxc guide: one oxlint and one oxfmt over the whole repo, no per-package `lint` script. `//#lint` depends on
  nothing: the `unocss/order` rule reads the one root `uno.config.ts` (`.oxlintrc.json` `settings.unocss.configPath`),
  which loads the preset from its source, and the order the preset gives is the same in every package. A root task's inputs are every file in the repo, so any
  edit misses its cache; that is the guide's stated trade-off. A `--filter` run never selects a root task.
- New package: `turbo gen package` (non-interactive: `turbo gen package --args <published|internal|plugin> <kebab-name> "<description>" <node|browser|both> <install|skip>`; `skip` leaves out `pnpm install`, to make several packages and install once). `published` makes `@conciv/<name>`, built with tsdown (`tsdown.config.ts`) and registered for release; `internal` makes `@internal/<name>`, private and source-only (exports point at `src`, no build script). Both live in `packages/<name>`. `plugin` makes `@conciv/plugin-<name>` in `packages/plugins/<name>`, registered for release like a published one: the runtime picks its parts (`node` the engine part `src/<name>.ts`, `browser` the browser part `src/plugin-experimental.tsx` built by `experimental()` in `vite.config.ts` with its `uno.config.ts` and `scripts/build-css.ts` sheet, `both` both), in the #1217 plugin shape. Each kind comes with the five test folders; a published package and a plugin also get a `test` script with their first test, the public API snapshot `test/unit/api.unit.test.ts`. The generator lives in `packages/publish/turbo/generators/`; its test is `packages/publish/test/it/package-generator.it.test.ts`.
- `pnpm test` builds first (`turbo run test` dependsOn `build`). Don't hand-rebuild `dist/`; use turbo.
  So a green `test` already proves the build: don't run a separate `build` gate unless the package has
  no `test` script (`@conciv/serve`, `@conciv/ui-kit-tap`, the `conciv-e2e-*` apps).
- Package gates filter bare: `turbo run test --filter=<pkg>`. A TRAILING `<pkg>...` means "and all its
  DEPENDENCIES" (28 real suites here instead of 1), not "and its dependents"; `.claude/hooks/turbo-filter-gate.sh`
  blocks it for test/typecheck. The dependents selector is the LEADING form `--filter=...<pkg>`.
  The same hook also blocks an unfiltered `turbo run test` or `turbo run typecheck`, including the bare
  root scripts `pnpm test` and `pnpm typecheck` (which expand to it), and a bare `vitest` or `vitest run`
  with no test file/glob and no `-t`/`--testNamePattern`; pass a `--filter` (or a file argument) instead.
- Affected-only shortcuts for a branch: `pnpm test:affected` / `typecheck:affected` / `build:affected`
  (`TURBO_SCM_BASE=origin/main turbo run <task> --affected`). `turbo.json` sets
  `futureFlags.affectedUsingTaskInputs`, so `--affected` selects a TASK when a changed file is one of its
  inputs or a task it depends on is selected: a test-only edit reruns that package's `test` and `typecheck`
  and no dependent and no build, and a `src` edit reruns every dependent through `^build`. A UnoCSS config scans
  only its own package and packages it depends on (the app: its kits); no package scans a plugin's source, and every
  plugin, the built-ins page, terminal and ios included, builds its own utilities-only sheet
  (`presetConciv({sheet: 'plugin'})`) and adds it with `ctx.add(Style, css)`. That holds only while every task `test` and `typecheck` depend on (`build`) excludes tests,
  specs and stories from its `inputs`, as the `content.filesystem` globs do. `apps/storybook` keeps one root input:
  the story files it reads, which no build reads. `--filter=...[ref]` ignores the flag and
  still selects whole packages plus manifest dependents.
  A root file in `globalDependencies` (`pnpm-workspace.yaml`) selects every task.
- Gates run with the turbo cache on. `turbo run --force` is banned by `.claude/hooks/turbo-filter-gate.sh`
  (the cache hash already covers source and deps); if a dist looks stale, delete that package's dist
  (`rm -rf packages/<pkg>/dist`) and rerun without `--force`. `turbo.json` pins no `cacheDir`, so turbo
  uses its own default inside the checkout: a committed `cacheDir` pointing outside the repo escapes the
  checkout on CI runners, where nothing exists above the workspace.
  Turbo shares the main checkout's `.turbo/cache` with every git worktree automatically. Never set
  `TURBO_CACHE_DIR` or pass `--cache-dir`: a second store makes runs miss each other's results, and
  `.claude/hooks/turbo-filter-gate.sh` blocks it.
- Disk: the local turbo cache is capped at 5GB and 7 days by turbo's own `cacheMaxSize` and `cacheMaxAge`
  (`turbo.json`); the e2e app builds (`e2e/*` with `.next`, `.output` or `.svelte-kit` output) are not cached;
  agent sessions run with `NODE_DISABLE_COMPILE_CACHE=1` (`.claude/settings.json` `env`, passed through by
  turbo), so vite writes no Node compile cache to `/private/tmp`.
- Commit hooks: `prek` (devDep `@j178/prek`, config `.pre-commit-config.yaml`) runs `oxlint --fix`
  and then oxfmt on staged files, so whatever the lint autofix rewrites is formatted before it is
  restaged. `pnpm install` auto-activates the hook via the `prepare` script; no per-clone step.
  Whole-project gates (typecheck/build/test) are not in hooks; run them manually.
- Dev loop: every host consumes workspace `@conciv/*` packages from `dist`, exactly like a consumer;
  nothing is served from `src/`. `pnpm dev:watch` runs `turbo watch dev --filter=@internal/frontend-defaults`:
  the shell's dev server plus a rebuild of each dependency's `build` when its sources change, so a
  kit edit rebuilds that package's `dist` and Vite reloads the page. Outside that loop, rebuild a
  package with `pnpm --filter <pkg> build`; restart the dev server for server-side edits. NEW
  UnoCSS utility classes added in ui-kit src appear after the `@conciv/app` rebuild (the widget css is
  generated at that build).
- Vite 8 auto-enables `server.forwardConsole` when it detects an agent env (`AI_AGENT` checked first,
  then `CLAUDECODE` etc.); combined with `@tanstack/devtools-vite`'s server-to-browser console pipe,
  a single page `console.error` round-trips forever as growing `[Server] ...` entries (12+ GB tabs
  observed). `concivSolidConfig` (unplugin) now sets `server.forwardConsole: false`
  unconditionally for every host wired through the conciv vite plugin, so scrubbing agent env vars
  before starting a dev server is no longer load-bearing.
- On large commits the prek hook can abort with a `next-index-*.lock.lock` error (file-lock race).
  Recover by running `pnpm format:fix` manually, then `git commit --no-verify`.
- Never kill a dev server with `kill $(lsof -ti tcp:PORT)`. That also matches the user's connected
  browser and kills their tab. Use `lsof -ti tcp:PORT -sTCP:LISTEN`.
- Never `pkill -f` a bundler name either. `pkill -f vite`, `pkill -f "vite dev"` and `pkill -f vite.js`
  are all machine-wide: sessions run in parallel worktrees with a server each, so one lane tidying up
  stops every other lane's server mid-task, and that reaches them as a server that died on its own
  with no reason in its log.
- Narrowing the pattern does not rescue it. pnpm rewrites the script it runs, so a server started as
  `dev:vite --port 24312` is really `vite dev --port 3000 --port 24312`, and a pattern written against
  the name you passed matches nothing: the kill reports success, the old server keeps serving, and the
  next measurement reads a process you believe you restarted. A pattern narrow enough to be safe is
  narrow enough to miss, which leaves no width at which `pkill -f` is the right tool.
