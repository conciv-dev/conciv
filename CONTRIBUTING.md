# Contributing to conciv

Thanks for taking a look. conciv is pre-1.0 and moves fast, so the best first step is to run the
[example app](./apps/examples/tanstack-start), poke around, find something rough, and open an
issue. Bug reports, docs fixes, and small PRs are all welcome. Browse existing work on the
[issue tracker](https://github.com/conciv-dev/conciv/issues), and if you want a place to start,
look for issues labeled
[`good first issue`](https://github.com/conciv-dev/conciv/issues?q=is%3Aopen+is%3Aissue+label%3A%22good+first+issue%22).

## Setup

You need Node.js >= 26 and pnpm. The exact pnpm version is pinned in root `package.json`'s
`packageManager` field; use [corepack](https://github.com/nodejs/corepack) to get that exact
version instead of whatever you have installed globally. Node 26 no longer bundles corepack, so
install it from npm first:

```sh
git clone https://github.com/conciv-dev/conciv.git
cd conciv
npm install --global corepack@latest
corepack enable
pnpm install
```

`pnpm install` also activates the pre-commit hook (via the `prepare` script, which runs
`prek install`), so there's no extra setup step needed.

Then start the dev loop:

```sh
pnpm dev
```

This runs the [`tanstack-start` example app](./apps/examples/tanstack-start) with conciv wired
in, so you get a live page with the widget attached.

## Repo layout

| Path                 | What's there                                                                                                                 |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `packages/`          | The engine and widget packages, the shared packages, the test utilities and the Solid `ui-kit-*` component kits              |
| `packages/plugins/*` | One package per plugin (page, terminal, tanstack, ios, recorder, test-runner, try-it, whiteboard)                            |
| `apps/examples`      | Demo consumer apps (`tanstack-start`, `nextjs-app`) with conciv wired in                                                     |
| `apps/site`          | conciv.dev, the marketing/docs site (React + TanStack Start)                                                                 |
| `apps/storybook`     | Component storybook for the Solid UI kits                                                                                    |
| `e2e/`               | Real host apps (Vite, Next.js, Astro, SvelteKit, ...) that run the built widget under Playwright                             |
| `native/swift`       | ConcivWidget iOS SDK, the ConcivDemo app, and the `ios-example` engine host (`pnpm exec turbo run dev --filter=ios-example`) |

The packages are laid out as Backstage lays out its packages. Each side has the same four kinds:

| Kind       | Engine (node)                | Widget (browser)              | Holds                                                           |
| ---------- | ---------------------------- | ----------------------------- | --------------------------------------------------------------- |
| Plugin API | `@conciv/backend-plugin-api` | `@conciv/frontend-plugin-api` | what a plugin author imports                                    |
| App API    | `@conciv/backend-app-api`    | `@internal/frontend-app-api`  | the machinery behind the plugin API; plugins never import it    |
| Defaults   | `@conciv/backend-defaults`   | `@internal/frontend-defaults` | the product with no plugin in it                                |
| App        | `@conciv/backend`            | `@conciv/app`                 | the shipped product: the defaults plus the plugins conciv ships |

`@conciv/*` packages are published; `@internal/*` packages are private. See the package map in
[`docs/agents/packages.md`](./docs/agents/packages.md) for what goes where.

## Everyday commands

This is a pnpm + turbo monorepo.

| Command           | What it does                                                                      |
| ----------------- | --------------------------------------------------------------------------------- |
| `pnpm build`      | Build all packages                                                                |
| `pnpm typecheck`  | Typecheck all packages                                                            |
| `pnpm test`       | Run all tests (this builds first, turbo caches, so it isn't a separate slow step) |
| `pnpm lint`       | Lint the whole repo with oxlint (`pnpm lint:fix` applies autofixes)               |
| `pnpm format`     | Check formatting with oxfmt without writing                                       |
| `pnpm format:fix` | Format with oxfmt                                                                 |

To scope a gate to a single package, filter it bare:

```sh
pnpm turbo run test --filter=@conciv/some-package
```

Careful with trailing dots: `--filter=@conciv/some-package...` means "this package **and all its
dependencies**", which can turn one test suite into dozens. Leave the filter bare unless you
specifically want the dependency fan-out.

For local iteration on a branch, the affected-only shortcuts are usually faster:

```sh
pnpm test:affected
pnpm typecheck:affected
pnpm build:affected
```

## Testing rules that matter to contributors

- Every package has `test/unit`, `test/it`, `test/e2e`, `test/fixtures` and `test/utils`. Mounted UI is
  tested in vitest browser mode (Chromium), never jsdom; happy-dom only for code that mounts nothing.
- A test lives in the package whose code it tests, in the cheapest place that proves it: unit, then it,
  then e2e. A plugin tests itself from its own package with the test utilities
  (`@conciv/backend-test-utils`, `@internal/frontend-test-utils`).
- The `e2e/` suites load the prebuilt widget bundle, so rebuild it first or you'll be testing stale
  code: `pnpm turbo run build --filter=@conciv/app`.
- Don't add tests under `apps/examples/*`: example apps are demos, not test subjects. Verify
  behavior through the owning package's own tests instead.

## Code style

- **Functions, not classes.**
- **No IIFEs**, unless a specific situation genuinely requires one.
- **Zero code comments** in TypeScript/JavaScript. A lint rule (`conciv/no-comments`) will
  autofix-delete anything that isn't a `@ts-`/`eslint-` directive, so write self-explanatory code
  instead of explaining it in a comment.
- TypeScript is strict. Avoid `any`, `as` casts, and `@ts-ignore`.
- Formatting is handled by oxfmt (no semicolons, single quotes, trailing commas), so run
  `pnpm format:fix` rather than hand-formatting.
- File names are kebab-case.

This list is the short version. See [`AGENTS.md`](./AGENTS.md), the topic files in [`docs/agents/`](./docs/agents/)
and the package rules in [`packages/plugins/AGENTS.md`](./packages/plugins/AGENTS.md) and
[`packages/harness/AGENTS.md`](./packages/harness/AGENTS.md) for the full set of conventions, including router idioms,
Solid/Ark landmines, and testing rules.

## Before you open a PR

1. Get everything green: `pnpm typecheck && pnpm test && pnpm lint` (a green `test` run already
   proves the build, since `test` depends on `build`).
2. Run `pnpm exec fallow audit --changed-since main --format json` and fix anything it reports as
   newly introduced (dead code, unused exports, duplication, new circular deps). CI runs the same
   check and blocks on new findings.
3. If your change touches a published package (anything under `packages/` that isn't `private`,
   including `@internal/frontend-defaults` since it ships inside the `@conciv/app` widget bundle), add a
   changeset:
   ```sh
   pnpm changeset
   ```
   If it doesn't need a release note, apply the `no-changeset` label to the PR instead. CI's
   `check-changesets` job blocks merges that have neither.
4. Follow the commit style used in this repo: a conventional-commit prefix, optionally scoped,
   referencing the issue inline when there is one. For example:
   - `feat(ui-kit-chat): #431 transcript virtualization`
   - `fix(conciv): #478 grab card clears on send`
   - `docs: add CONTRIBUTING.md`
   - `chore(storybook): nest plugin stories under Plugins/<Name>/tool`
5. Write a PR description that covers: what changed and why, how you verified it (commands you
   ran, manual testing), and a link to the issue it addresses, if any.
6. Keep the PR focused: one logical change per PR is much easier to review than a bundle of
   unrelated fixes.

If a large `git commit` fails with a `next-index-*.lock.lock` error, that's a file-lock race in
the pre-commit hook, not a real problem: run `pnpm format:fix` by hand, then `git commit --no-verify`.

## Project status

conciv is pre-release (v0) with no external users yet, so we reshape internal APIs freely.
Breaking an internal contract to make the design better is fine, just update the call sites in
the same PR.

## Releasing

Publishing to npm is CI-only, via OIDC trusted publishing; contributors never publish from a
laptop. See [`docs/agents/releasing.md`](./docs/agents/releasing.md) for the full flow.

## Questions

Open a [GitHub issue](https://github.com/conciv-dev/conciv/issues). For bugs, a minimal repro
helps enormously; for questions or ideas, the `question` label is a good fit.

## Code of conduct and license

Be kind and assume good faith. conciv is [MIT licensed](./LICENSE).
