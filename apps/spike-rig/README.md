# @internal/spike-rig

## Overview

Spike rig: runners, scorers and evidence tooling for the wave-1 spikes.

## Invariants

- Private to conciv and never published: its exports point at `src`, nothing builds it, and the packages that use it
  inline it into their own builds.
- `src/s01/turn-log.ts` is the S-01 turn log schema (`TurnRecordSchema`, `RebaseRecordSchema`, `TurnLogLineSchema`);
  its fixtures are `fixtures/s01-turn-log/{valid,invalid}`. The driver and the scorer import it and do not edit it.
- `tsconfig.json` extends the preset and sets no `include`; the preset covers `src`, `test`, `scripts` and the root `*.ts`.

## Side Effects

- None: the package root holds configs and the manifest only.

## Verification

- Typecheck and lint: `pnpm turbo run typecheck --filter=@internal/spike-rig` at the repo root (turbo runs the builds it
  needs first), then `pnpm lint`.
- Tests: `pnpm turbo run test --filter=@internal/spike-rig` runs `test/unit/turn-log.unit.test.ts`.
