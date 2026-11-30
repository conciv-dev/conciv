# grab/src

## Overview

`grab.ts` re-exports the element-grab types from `@conciv/frontend-plugin-api/grab`, which owns them, and defines the picker shape (`GrabActions`, `GrabProvider`) and two label helpers. `capture/` holds the page-capture schema (`schema.ts`) and the sanitiser behind `captureDocument` (`sanitise.ts`, with `outline.ts`, `fields.ts`, `anchor.ts` and `redact.ts`).

## Invariants

- `sourceLabel` drops the location when `filePath === ''` (`whereLabel`, `grab.ts`).
- `composeGrabText` answers `fallback` when the snippet or the source is missing.
- `captureDocument` returns only a `Capture` that parses under `CaptureSchema`, and the redaction counts are at least the number of values it removed (`capture/redact.ts`).

## Side Effects

- None

## Verification

- Run: `pnpm exec turbo run test --filter=@conciv/grab` from the repo root (turbo builds the package and its dependencies first)
