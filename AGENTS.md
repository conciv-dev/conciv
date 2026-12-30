<!-- intent-skills:start -->

## Skill Loading

Before substantial work:

- Skill check: run `pnpm dlx @tanstack/intent@latest list`, or use skills already listed in context.
- Skill guidance: if one local skill clearly matches the task, run `pnpm dlx @tanstack/intent@latest load <package>#<skill>` and follow the returned `SKILL.md`.
- Monorepos: when working across packages, run the skill check from the workspace root and prefer the local skill for the package being changed.
- Multiple matches: prefer the most specific local skill for the package or concern you are changing; load additional skills only when the task spans multiple packages or concerns.

<!-- intent-skills:end -->

# AGENTS.md

<!-- Loaded into every agent session. Keep it to what an agent cannot learn from the code, a lint rule or a hook,
and put the rest in docs/agents/ or a package's own AGENTS.md. -->

Conventions for agents and contributors working in this repo. Product/architecture overview lives in
README.md; this file is the non-obvious operational rules.
Detail lives in topic files; read one when the task matches its line.

## Read first when the task needs it

- `docs/agents/testing.md`: before writing or changing a test, or raising a test budget.
- `docs/agents/packages.md`: before adding, moving or splitting a package, or deciding where code goes.
- `docs/agents/code-style.md`: the full code style, including what lint already enforces.
- `docs/agents/toolchain.md`: before changing a build (tsdown, Vite, UnoCSS sheets), turbo config, the dev loop or
  hooks, or when a gate, cache or `intent list` misbehaves.
- `docs/agents/dev-server.md`: before running a host to act in it, or driving one from a script or CI — the
  commands that get a page from nothing to a logged-in widget `list_tabs` can see, by a one-time code or by a
  granted token. Read it instead of reporting "blocked on widget authorization".
- `packages/uno-preset/README.md`: before writing any class — the allowed spacing and size numbers, the named sizes
  above 56, the icon steps, and every blocklist rule with the message it shows.
- `docs/agents/releasing.md`: before a release, a changeset, or adding a published package.
- `docs/agents/frameworks.md`: before TanStack Router work, or a zag/Ark component in Solid.
- `docs/agents/fallow.md`: when fallow flags something, before deleting "unused" code, or for the fallow task map.
- `docs/agents/logging.md`: before writing a log line, starting background work, or touching evlog.
- `packages/plugins/AGENTS.md`: before plugin work (plugin APIs, saved state, styles, the whiteboard).
- `packages/harness/AGENTS.md`: before harness or test-runner adapter work, or anything about CLI permission asks.

The two package files load on their own in tools that read nested `AGENTS.md`/`CLAUDE.md` files; read them yourself
in a tool that does not.

## Commands

- Install: `pnpm install`, also in a fresh git worktree (`intent list` and the gates need it).
- Gate one package: `turbo run test --filter=<pkg>` (it builds first, so a green test proves the build) and
  `turbo run typecheck --filter=<pkg>`. One file: `pnpm vitest run <file>` in that package.
- Gate a branch: `pnpm test:affected` / `typecheck:affected` / `build:affected`.
- Lint and format: `pnpm lint` / `pnpm lint:fix` (oxlint), `pnpm format` / `pnpm format:fix` (oxfmt). The commit
  hook runs `oxlint --fix` and oxfmt on staged files.
- Run agent and background gates with `TURBO_CONCURRENCY=70%`.
- `.claude/hooks/turbo-filter-gate.sh` blocks an unfiltered `pnpm test`, `pnpm typecheck` or `turbo run test`, a
  trailing `--filter=<pkg>...` (it adds the package's dependencies; dependents are `--filter=...<pkg>`), `--force`,
  and a second turbo cache (`TURBO_CACHE_DIR`, `--cache-dir`). If a dist looks stale, delete it and rerun.
- Turbo rebuilds `dist/`; don't rebuild it by hand.
- Root `e2e/` suites load the prebuilt widget bundle: run `pnpm turbo run build --filter=@conciv/app` first.
- If the commit hook aborts with a `next-index-*.lock.lock` error, run `pnpm format:fix`, then
  `git commit --no-verify`.
- A branch cut before the import reorder (`d03fd98725`) conflicts with main in its import blocks. Do not resolve
  those by hand: take main's side, then run `pnpm exec oxlint --fix .` over the rebased tree, which reproduces the
  ordering for every file including the ones your branch adds. `oxlint .` must exit 0 before you commit. The same
  applies to any later mechanical reformat: regenerate it, never merge it.
- Kill only a process you started, by the pid you kept when you started it. Several conciv dev servers run at
  once, one per worktree, each belonging to a different session. Never `pkill -f vite`, `pkill -f node`,
  `killall node`, or any kill of a pid you did not start: broad enough to match yours, the pattern stops every
  other worktree's server too, and narrow enough to be safe, it matches nothing and leaves the old server
  serving (`docs/agents/toolchain.md`).
- To free a port, first prove it is yours: `lsof -ti tcp:PORT -sTCP:LISTEN` must answer the pid you started.
  If it answers anything else the server is another session's, so leave it and say so. Without `-sTCP:LISTEN`,
  `lsof` also matches the user's connected browser and kills their tab.

## Rules

- Plugins import the plugin APIs (`@conciv/backend-plugin-api`, `@conciv/frontend-plugin-api`), never the app APIs
  behind them; the defaults ship no plugin. Which package holds what: `docs/agents/packages.md`.
- A plugin's code lives only in its own package under `packages/plugins/`, engine and browser part together.
- Add nothing to the `ui-kit-*` packages or the internal plugin ui without the maintainer's specific request; a plugin
  that misses a part builds it in its own package.
- The design system has layers; put a component in its layer (`docs/agents/packages.md`, "The design system"):
  `ui-kit-system` is compound parts wrapped around Ark UI, under Ark's own part and prop names; a composed component
  with props lives in a `styled/` folder or in `ctx.ui`, never in the kit. Extend the existing part; never add a
  sibling component next to it.
- A harness runs turns through `chat()`; never spawn or decode a CLI yourself, and never special-case a CLI in core
  or the widget.
- State is created by its owner and passed in; no module-level state, in product or test code.
- No dependency loop between workspace packages through any field, dev and peer dependencies included.
- Build order comes from real dependencies: fix it with a dependency, never a cross-package turbo `pkg#task` edge.
- No code exists for tests: a test reaches the product through the rpc, the plugin API or the config, never through
  a test-only option, export or branch.
- zod validates every untrusted input where it enters (rpc `oc.input(...)`, each piece a Hono route reads).
- A PR that changes a published package (`@internal/frontend-defaults` included, it ships in the widget) adds a
  changeset naming only `@conciv/*` packages (`@conciv/app` for frontend-defaults), or takes the `no-changeset`
  label. Check with `pnpm conciv-publish check-changesets --require-coverage --base origin/main`.
- CI publishes to npm. Add a changeset and leave `pnpm release` and `release:version` to CI.
- The color token set is closed. Use only the tokens in the token table
  (`packages/ui-kit-system/src/tokens.css`). Do not add, rename, split or remove a token, or define a local
  color (`--my-color`, `color-mix()` of your own, a hex value, a `/NN` transparency) without the maintainer's explicit
  OK in the conversation. If no token fits, stop and ask; never invent one.

## Code style lint does not catch

- Functions, not classes (sole exception: `DelegatingTextAdapter` in `packages/harness/src/adapters.ts`).
  No IIFEs unless explicitly required.
- Avoid `any`, `as` and `@ts-ignore`.
- Import declarations are ordered by length, shortest line first, and the names inside each brace are ordered
  by oxc's `sort-imports`. Both are lint errors, both have a fixer, so `pnpm lint:fix` writes them for you.
  An import with no specifiers (`import './x.css'`) is pinned where it stands and nothing moves across it, so a
  stylesheet keeps its place in the cascade; a blank line ends a block, which is how a group keeps an order of its
  own. A file that stands in for code someone else wrote — a fixture the product reads or edits — is exempt in
  `.oxlintrc.json`, by directory and with a reason, never file by file.
- Solid: no raw `createSignal`/`createEffect` in new code; use `createMemo`, `createResource`, solid-query or
  `@solid-primitives/*`, and if none fits, say why in the PR and get maintainer sign-off. React (`apps/site`): no
  `useEffect`/`useLayoutEffect`.
- Style with UnoCSS classes. Colors come from tokens and a value the theme has is its class; a one-off value is fine
  as a bracket in its component. Add to the preset only what two packages share. No new `.css` files or rules.
- Spacing and size numbers come from the two short lists in `packages/uno-preset/README.md`; the blocklist refuses the
  rest, in the generator and in lint, stories included. Over 56 a size takes a named one (`sm`, `md`, `lg` …), never a
  number.
- An icon is as big as its text: it carries no `size-*`, and a control that wants another size sets a step
  (`icon-xs` … `icon-xl`) on itself or on the icon.
- Never hand-size one part to fit another: no number, bracket or `calc` that restates another element's size. A part
  sits in a slot one line tall and the layout gives it its size.
- Write no code comments (lint deletes them); name things so the code explains itself.

## Tests

- A test lives in the package whose code it tests, in the cheapest place that proves it: unit, then it, then browser
  e2e, then the root `e2e/` host app.
- It does what a user does (roles, labels, text, `user-event`) against real implementations: the engine or the fake
  engine from the test utilities, never mocks. No sleeps.
- One `describe` per user flow, consecutive steps in one test.
- The test budget is a review gate, not a counter to bump: follow the procedure in `docs/agents/testing.md`.

## Security & safety

- The core dev server binds `127.0.0.1` only. Never commit or log credentials/tokens.

## Project status

- Pre-release (v0), no external users: reshape internal APIs freely and update all call sites; no
  back-compat shims.

---

<!-- fallow:setup-hooks:start -->

## Fallow local gate

Before any `git commit`, run `fallow audit --format json --quiet --explain --gate-marker agent`. A `git push` is not audited: it moves only commits the commit gate already audited, and CI audits the PR (`.github/workflows/fallow.yml`). If the verdict is `fail`, fix the reported findings before retrying. Treat JSON runtime errors like `{ "error": true, ... }` as non-blocking. Agent sessions pin the comparison base to `origin/main` through `.claude/settings.json` `env.FALLOW_AUDIT_BASE`, so every commit is judged as the whole branch against main; a session started before that setting existed must be restarted to pick it up.

The rest of this section, and the fallow task map, are in `docs/agents/fallow.md`.

<!-- fallow:setup-hooks:end -->
