# Releasing (npm publish)

- Publishing is CI-only, via OIDC trusted publishing (`.github/workflows/release.yml` runs
  `changesets/action` with `id-token: write`, `NPM_TOKEN` empty). There is NO npm token for humans;
  running `pnpm release` locally 404s (`E404` on the registry PUT). Never publish from a laptop — the one
  exception is a brand-new package's first publish, which CI cannot do (see "Adding a new PUBLISHED package").
- The flow, end to end:
  1. Land a PR that adds a changeset (`pnpm changeset`, or hand-write `.changeset/<name>.md`). Do NOT
     run `release:version` or `release` yourself; those are the CI steps.
  2. On merge to `main`, `changesets/action` opens a `chore: version packages` PR that runs
     `pnpm release:version` (consumes changesets → bumps versions + CHANGELOGs, resyncs the lockfile).
  3. Merging that version PR triggers `pnpm release` in CI: `turbo run build publint attw`, then
     `changeset publish` to npm with provenance.
  4. Every Release run first runs `pnpm conciv-publish unpublished` and, when npm lacks this checkout's
     version of any published package, `pnpm release` and then pushes the new git tags through the GitHub API,
     even with changesets pending. So a version PR
     merged while more changesets land still publishes; there is no need to hold merges for a release.
     Release runs queue and are never cancelled mid-publish.
- All `@conciv/*` share ONE version: `.changeset/config.json` sets `fixed: [["@conciv/*"]]`, so a single
  changeset bumps the whole set in lockstep (currently the 0.0.x patch line). One changeset entry naming
  any `@conciv/*` package is enough to release them all.
- EVERY PR that changes published packages (including `@internal/frontend-defaults`, which ships inside the `@conciv/app` widget bundle)
  needs a changeset or the `no-changeset` label — CI `check-changesets --require-coverage` blocks
  otherwise. A changeset names only `@conciv/*` packages, never a private one: for a frontend-defaults change, name
  `@conciv/app` (`check-changesets` refuses a private name, which would stop changesets' version run). Verify locally before handoff:
  `pnpm conciv-publish check-changesets --require-coverage --base origin/main`.
- Adding a new PUBLISHED package (`private` unset/false)? Name it `@conciv/<kebab-name>` (`assertPublicSet`
  refuses any other name on a package that is not private, and any `@internal/*` one); give it
  `homepage: https://conciv.dev` + a `repository` block with its `directory` (matches every public manifest).
  Its first publish is a human's, ONCE: after the `chore: version packages` PR that first bumps it has merged,
  from `main`, `npm login` then `pnpm conciv-publish sync` — that first-publishes the name and wires its trusted
  publishing. Not before it is versioned: `sync` refuses a package still at `0.0.0` (`PACKAGE_UNVERSIONED`). CI
  cannot do it at all, since trusted publishing only configures a name the registry already has. Until the sync,
  nothing says so loudly: beside another package that needs publishing the run fails with
  `E404: 404 Not Found - PUT https://registry.npmjs.org/@conciv%2f<name>` (npm's answer for a name that never
  existed, not a credential problem); alone, `unpublished` does not see it at all, so the `publish` job skips and
  the package simply never ships. After the sync CI publishes it with the rest.
- Before opening a release PR: `pnpm typecheck && pnpm build && pnpm test`, run
  `pnpm exec fallow audit --changed-since main --format json` and fix anything INTRODUCED (see the fallow
  section). `pnpm release:check` (build + publint + attw) mirrors the CI validate step locally. CI's `repo-checks`
  job runs the same publint and attw on every PR.
