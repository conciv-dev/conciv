# @internal/spike-rig

## Overview

Spike rig: runners, scorers and evidence tooling for the wave-1 spikes.

## Invariants

- Private to conciv and never published: its exports point at `src`, nothing builds it, and the packages that use it
  inline it into their own builds.
- `src/s01/turn-log.ts` is the S-01 turn log schema (`TurnRecordSchema`, `RebaseRecordSchema`, `TurnLogLineSchema`);
  its fixtures are `fixtures/s01-turn-log/{valid,invalid}`. The driver and the scorer import it and do not edit it.
- `spikes/` holds one README per spike, the result schemas in `spikes/_schema` (generated from the zod schemas in `src/validate-run.ts`) and the run-output convention. Run output itself is never committed.
- `src/validate-run.ts` checks one run directory: `node apps/spike-rig/src/validate-run.ts <runDir>` exits 0 when `manifest.json` and `result.json` validate and agree, 1 when not, 2 on bad usage.
- `src/s03/catalogue` holds the S-03 catalogue tools, each run with `node apps/spike-rig/src/s03/catalogue/cli.ts <command>`: `intake <csv> <out.jsonl>` (X-02 CSV to JSONL; refuses duplicate or malformed ids, missing or unknown columns, and a `sensitive`/`sensitiveKind` mismatch), `tally <catalogue> <verdicts>` (the guard false-block tally; exit 0 pass, 1 fail, 3 undecided), `packet <catalogue> <verdicts> <imagesDir> <outDir>` (the blind two-rater packet, refused if any line names a model, pin or variant) and `demo <fixturesDir> <runsDir>` (a fixture-only run that `validate-run.ts` accepts).
- `src/s03/anchors` holds the S-03 anchor harness, each run with `node apps/spike-rig/src/s03/anchors/cli.ts <command>`: `snapshot <local> <out.mhtml>`, `reresolve --ops --day0 --dayN --out`, `audit-sheet <records.jsonl> <out.csv> --seed` and `demo --fixtures --runs-dir`. It loads local fixture pages only (`file:` or `127.0.0.1`), snapshots them to `.mhtml` over CDP and injects `packages/overlay-runtime/dist/overlay-runtime.global.js` with `page.evaluate`. Fixtures are `fixtures/s03-anchors/<siteKey>/{day0.html,dayN.html,ops.json}`. Exit codes: 0 ok, 1 error, 2 undecided, 64 usage.
- `scripts/` holds the three S-01 protocol checkers, each run with `node apps/spike-rig/scripts/<name>.ts`: `roster-check.ts` (the Site roster, `spikes/_roster/sites-v1.json`), `corpus-check.ts` (a prompt corpus against the S-01 protocol) and `rebase-check.ts` (exit item d from the Rebase ratios). Each exits 0 when every predicate passes, 1 when one fails, 2 when nothing fails but something is undecided. They read their data from `spikes/`.
- `src/s01/score/` is the S-01 scorer (exits (a) to (e), the (d) render and diff, blind rater packets, per-pin exit): `node apps/spike-rig/src/s01/score/main.ts`; see its README.
- S-02: `src/s02` is the runner (`node apps/spike-rig/src/s02/main.ts --runs-dir <dir>`, three local fixture Sites by default; `--sites roster --h19-approved` for the twenty, after `--check-only`), `fixtures/s02` holds the 20 overlays and the pilot Sites. It needs `apps/extension/dist` (built by its test util when missing).
- `src/x03/` is the X-03 stage A tooling (consent-gated Prompt Event exporter, reconcile and replay harness, blind rater packets, Cohen's kappa, stage A scorer); see its README. Run: `node apps/spike-rig/src/x03/main.ts <export|replay|packet|score>`. Its tests need `NAPL_BIN`, which `turbo.json` passes through to `test`.
- `tsconfig.json` extends the preset and sets no `include`; the preset covers `src`, `test`, `scripts` and the root `*.ts`.

## Side Effects

- None: the package root holds configs and the manifest only.

## Verification

- Typecheck and lint: `pnpm turbo run typecheck --filter=@internal/spike-rig` at the repo root (turbo runs the builds it
  needs first), then `pnpm lint`.
- Tests: `pnpm turbo run test --filter=@internal/spike-rig` runs `test/unit/turn-log.unit.test.ts`, `test/unit/validate-run.unit.test.ts` and `test/unit/protocol-scripts.unit.test.ts`, which drives the three `scripts/` checkers as child processes over synthetic inputs (the fixtures are in `test/fixtures` and `test/utils`).
