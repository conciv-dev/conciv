<!-- intent-skills:start -->

## Skill Loading

Before substantial work:

- Skill check: run `pnpm dlx @tanstack/intent@latest list`, or use skills already listed in context.
- Skill guidance: if one local skill clearly matches the task, run `pnpm dlx @tanstack/intent@latest load <package>#<skill>` and follow the returned `SKILL.md`.
- Monorepos: when working across packages, run the skill check from the workspace root and prefer the local skill for the package being changed.
- Multiple matches: prefer the most specific local skill for the package or concern you are changing; load additional skills only when the task spans multiple packages or concerns.

<!-- intent-skills:end -->

# AGENTS.md

Conventions for agents and contributors working in this repo. Product/architecture overview lives in
README.md; this file is the non-obvious operational rules.
Detail lives in `docs/agents/`; read a file when the task needs it.

## Where to read more

- `docs/agents/packages.md`: before adding, moving or splitting a package, or deciding where code goes.
- `docs/agents/toolchain.md`: before changing a build (tsdown, Vite, UnoCSS sheets), turbo config, the dev loop or
  hooks, or when a gate, cache or `intent list` misbehaves.
- `docs/agents/testing.md`: before writing or changing a test, or raising a test budget.
- `docs/agents/releasing.md`: before a release, a changeset, or adding a published package.
- `docs/agents/frameworks.md`: before router, Solid/Ark, plugin, whiteboard or harness work, or permission asks.
- `docs/agents/fallow.md`: when fallow flags something, before deleting "unused" code, or for the fallow task map.

## Layout

- Each side has four kinds of package (backend / frontend):
  - Plugin API (`@conciv/backend-plugin-api` / `@conciv/frontend-plugin-api`): what a plugin author imports.
  - App API (`@conciv/backend-app-api` / `@internal/frontend-app-api`): the machinery; plugins never import these.
  - Defaults (`@conciv/backend-defaults` / `@internal/frontend-defaults`): the product with no plugin in it.
  - App (`@conciv/backend` / `@conciv/app`): the defaults plus the shipped plugins; `@conciv/app` builds the widget.
- A plugin's code lives only in its own package (`packages/plugins/*`), engine and browser part together.
- `@internal/*` is private (never published, inlined where it is used); `@conciv/*` is published.

## Hard rules

- No dependency loop between workspace packages through ANY field (`dependencies`, `devDependencies`,
  `peerDependencies`, `optionalDependencies`).
- Turbo order comes from real dependencies alone: no cross-package `pkg#task`; fix build order with a real
  dependency, never a turbo edge.
- No module-level state anywhere, product or test code (`conciv/no-module-state`): state is created by its owner and
  passed in.
- No code exists for tests: no test-only option, export or branch in product code.
- zod validates every untrusted input where it enters (rpc `oc.input(...)`, each piece a Hono route reads).
- Never kill a dev server with `kill $(lsof -ti tcp:PORT)`. That also matches the user's connected
  browser and kills their tab. Use `lsof -ti tcp:PORT -sTCP:LISTEN` (or `pkill -f vite`).
- EVERY PR that changes published packages needs a changeset or the `no-changeset` label; a changeset names only
  `@conciv/*` packages (for a frontend-defaults change, name `@conciv/app`).
- Publishing is CI-only. Never publish from a laptop.

## Commands

- Build: `pnpm build`. Typecheck: `pnpm typecheck`. Test: `pnpm test`. Lint: `pnpm lint` / `pnpm lint:fix`
  (oxlint). Format: `pnpm format` (check) / `pnpm format:fix` (oxfmt). Both: `turbo run quality` /
  `turbo run quality:fix`.
- Package gates filter bare: `turbo run test --filter=<pkg>`. Never a trailing `<pkg>...` (that adds its
  dependencies), never unfiltered, never `--force`, never `TURBO_CACHE_DIR` or `--cache-dir` (a hook blocks each).
- One file: `pnpm vitest run <file>` in that package.
- Affected-only shortcuts for a branch: `pnpm test:affected` / `typecheck:affected` / `build:affected`.
- Agent/background gate runs use `TURBO_CONCURRENCY=70%`.
- `pnpm test` builds first (`turbo run test` dependsOn `build`). Don't hand-rebuild `dist/`; use turbo.
- On large commits the prek hook can abort with a `next-index-*.lock.lock` error (file-lock race).
  Recover by running `pnpm format:fix` manually, then `git commit --no-verify`.

## Code style

- Functions, not classes. (Sole exception: `DelegatingTextAdapter` behind `makeTextAdapter`
  in `packages/harness/src/adapters/adapters.ts`, which the library's typing forces.)
- No IIFEs unless explicitly required.
- No identifier ending in "Of" (`conciv/no-of-suffix`): name a function with a verb first that says what its body does,
  e.g. `readApprovalAsk`, not `approvalAskOf`. Files copied from opencode in `packages/backend-app-api/src`,
  `packages/frontend-plugin-api/src` and `packages/frontend-defaults/src/runtime/{plugin,persistence}` keep the source's names, as do the files ported from ui-sdk in `packages/ui-kit-system/src/agent`.
- Zero code comments in TS/JS (only tool directives like `@ts-`/`eslint-` survive). The
  `conciv/no-comments` lint rule autofix-DELETES anything else, so don't write comments and let lint
  strip them; write self-explanatory code.
- TypeScript is strict (`noUncheckedIndexedAccess`, `verbatimModuleSyntax`, NodeNext). Avoid
  `any`/`as`/`@ts-ignore`.
- Solid: no raw `createSignal`/`createEffect` in new code; use `createMemo`, `createResource`, solid-query,
  or `@solid-primitives/*`; if none fits, say why in the PR and get maintainer sign-off. React (`apps/site`): no `useEffect`/`useLayoutEffect`. Full review laws:
  `.github/skills/code-review/SKILL.md`.
- Styling is UnoCSS classes only, from the preset's existing tokens: no new `.css` files or rules, no arbitrary
  values where a token exists (breakpoints use the named container variants `@xs`/`@sm`/`@md`/`@lg`, never
  `@[360px]`; motion uses the preset `anim-*` shortcuts).
- oxfmt: no semicolons, single quotes, no bracket spacing, trailing commas, printWidth 120.

## Testing essentials

- Folders `test/unit`, `test/it`, `test/e2e`, `test/fixtures`, `test/utils`; the name carries the kind
  (`x.unit.test.ts`, `x.it.test.ts`, `x.e2e.test.tsx`). Playwright only in the root `e2e/`. Never jsdom.
- A test lives in the package whose code it tests, in the cheapest place that proves it.
- Tests do what a user does: queries by role, label and text, `user-event`; assert with the jest-dom matchers.
- No mocks or stubs (`vi.fn`, `vi.mock`, `vi.spyOn`, `vi.stubGlobal`, `vi.stubEnv`, fake modules).
- No sleeps and no per-call timeouts.
- One `describe` per user flow, consecutive steps in one test; inputs as `it.each`/`it.for` tables.
- The test budget is a review gate, not a counter to bump: follow the procedure in `docs/agents/testing.md`.
- `e2e/` suites load the PREBUILT widget bundle: rebuild it (`pnpm turbo run build --filter=@conciv/app`) first.

## Security & safety

- The core dev server binds `127.0.0.1` only. Never commit or log credentials/tokens.
- CLI permission asks go to conciv's permission service; see `docs/agents/frameworks.md`.

## Project status

- Pre-release (v0), no external users: reshape internal APIs freely and update all call sites; no
  back-compat shims.

---

<!-- fallow:setup-hooks:start -->

## Fallow local gate

Before any `git commit`, run `fallow audit --format json --quiet --explain --gate-marker agent`. A `git push` is not audited: it moves only commits the commit gate already audited, and CI audits the PR (`.github/workflows/fallow.yml`). If the verdict is `fail`, fix the reported findings before retrying. Treat JSON runtime errors like `{ "error": true, ... }` as non-blocking. Agent sessions pin the comparison base to `origin/main` through `.claude/settings.json` `env.FALLOW_AUDIT_BASE`, so every commit is judged as the whole branch against main; a session started before that setting existed must be restarted to pick it up.

The rest of this section, and the fallow task map, are in `docs/agents/fallow.md`.

<!-- fallow:setup-hooks:end -->
