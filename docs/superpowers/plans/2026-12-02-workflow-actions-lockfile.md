# Workflow actions lockfile: not now

Decision plan for PR #1272 (`ci/workflow-lockfile`). Recommendation: **close #1272 and do not rebuild it yet.**

## What #1272 does

- Replaces every full-SHA pin in the seven workflows (`uses: actions/checkout@3d3c42e… # v7.0.1`) with a tag ref (`uses: actions/checkout@v7.0.1`), and moves the commit SHAs into a generated `.github/workflows/actions.lock` (`gh actions-lock`, GitHub's preview workflow lockfile).
- Adds `github/gh-actions-lock@verify/v0.5.1` before zizmor in `ci.yml`, to fail CI on a stale lockfile.
- Adds an AGENTS.md rule (rerun `gh actions-lock` after any `uses:` change) and a CODEOWNERS line.

## Why it is worse than main today

Main already does what a lockfile is for. Every `uses:` is a full commit SHA, and `.github/dependabot.yml` keeps the pins fresh weekly with a 7-day cooldown. #1272 weakens this:

1. **Tags are mutable until a repo setting changes.** The lockfile is only enforced once "Require lockfile" is on in repo settings, which the PR leaves to "after merge, for the maintainer". From merge until then, every workflow runs whatever the tag points to: exactly the tj-actions/changed-files attack shape the dependabot comment cites.
2. **The verify step is itself an unpinned, too-new action.** `github/gh-actions-lock@verify/v0.5.1` is referenced by a tag and is from 2026-11-25, which breaks the repo's 7-day age rule (the PR body admits it). It is also the only verify tag, so the tool is very new.
3. **Dependabot and the lockfile fight.** Dependabot bumps `uses:` lines but does not regenerate `actions.lock`, so every weekly bump PR would fail `--verify` until someone runs `gh actions-lock` by hand. Main has since merged two such bumps (#1310 fallow 3.48.0, #1311 zizmor-action 0.9.2), and #1272's lockfile still pins the old ones.
4. **More process for nothing:** one more generated file, one more AGENTS rule, one more CODEOWNERS entry, and no security gain over SHA pins.

## When to revisit

Do it when all of these hold:

- The workflow lockfile is generally available, not a preview.
- Dependabot regenerates `actions.lock` in its own bump PRs.
- The verify action has a release that is more than 7 days old and can itself be pinned by SHA.
- "Require lockfile" is switched on in the same change that drops the SHA pins, never after it.

## If the user still wants it now

Rebuild from main:

1. Run `gh actions-lock` on main's current pins (zizmor-action 0.9.2, fallow 3.48.0).
2. Keep the full-SHA `uses:` lines (the lockfile accepts SHA refs). This keeps the protection that exists today, whatever the repo setting.
3. Pin the verify action by SHA.
4. Add a dependabot-compatible way to refresh the lock: a workflow on dependabot PRs that runs `gh actions-lock` and pushes the lock. That workflow needs write permission, and zizmor will review it.

## Open questions for the user

- Close #1272 with no rebuild (recommended)?
