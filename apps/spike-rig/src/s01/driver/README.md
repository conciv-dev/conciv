# src/s01/driver

## Overview

The S-01 rig driver: it runs a Variant's prompts through a conciv engine (the stock `claude` harness on the live
path), with the napl and variant plugins, simulated Keep and rebase mode, and writes turn logs that conform to
`S01-turn-log-v1` with Amendments g4 and g5. It produces turn logs; scoring is `src/s01/score` (0.28).

## Commands

The entry is `main.ts`, which loads `cli.ts` through Vite's SSR loader so the workspace packages resolve from source.

```sh
node apps/spike-rig/src/s01/driver/main.ts check <runDir>
node apps/spike-rig/src/s01/driver/main.ts smoke <runDir> --pin <model> --prompts <smoke-v1.jsonl> [--captures <dir>] [--turn-timeout-ms <ms>] [--grant H-01]
```

- `check <runDir>`: validates every `<pin>/<variantId>.jsonl` under the run directory (the producer's own L1 and L5
  check, plus the Amendment g4/g5 producer rules below). Takes no flags.
- `smoke <runDir>`: the live smoke run (D5).
  - `--pin <model>` (required): the model id. The driver sets it on every session through the engine's
    `sessions.model` rpc, and the turn log records it as `pin`. It is validated before any filesystem use: one path
    segment of letters, digits and `. _ : -` that starts with a letter or digit, else exit 4.
  - `--prompts <file>` (required): a JSONL file of prompt records (`spikes/S-01/protocol/corpus-format.md`). The driver
    reads `promptId`, `variantId`, `turnIndex`, `siteKey` and `text`, and runs one Variant per `variantId`. `variantId`
    and `siteKey` are validated like the pin before anything is written; a row that fails is refused with exit 3.
  - `--turn-timeout-ms <ms>` (optional, default 600000): the per-turn deadline. A turn that does not end in time is
    recorded as an infrastructure failure (`error` starts with `infrastructure:`, `kept` false, no tool calls), the
    Variant's later prompts are not run, and the rebase proceeds. It never hangs.
  - `--captures <dir>` (optional): stored captures as `<dir>/<siteKey>/capture.json` and `snapshot.mhtml`. They feed
    `page_query` on the test engine path and are copied to `<runDir>/captures/<siteKey>/` for the rebase records.
  - `--grant <hold>` (repeatable): a human hold the operator states is granted. The live run starts only with
    `--grant H-01`. Without it the command prints `UNDECIDED: H-01`, writes nothing and exits 2.
  - The `NAPL_BIN` environment variable must be the path of a built napl binary (live path only).

## Exit codes

A closed set (`wave2-dispositions-g4.md` §C, C0). Every command uses it.

| code | meaning                                                                                                |
| ---- | ------------------------------------------------------------------------------------------------------ |
| 0    | PASS: the run directory's logs pass `check` (for `smoke`, after the run)                               |
| 1    | FAIL: a decided verdict. The driver decides none, so it never exits 1                                  |
| 2    | UNDECIDED, with the reason printed on stdout: `UNDECIDED: H-01` when the smoke hold is not granted     |
| 3    | input refused: a log line fails the schema, a rule below is broken, or `turn-00` is missing            |
|      | (also: a `turnIndex` recorded twice in one log, a prompts row with a hostile `siteKey` or `variantId`) |
| 4    | ERROR: a usage error (unknown command or flag, a missing argument), a crash or an I/O failure          |

## Base paths

Two named bases (Amendment g5, E2). Every path in a record is relative and is checked against its base.

- **Run directory** (`<runDir>`, its name is the `runId`): logs are `<runDir>/<pin>/<variantId>.jsonl`, and captures are
  `<runDir>/captures/<siteKey>/capture.json`. A Rebase record's `capturePath` must resolve under
  `captures/<siteKey>/` for its own `siteKey` (C7); any other value is refused (3).
- **Variant directory** (`<runDir>/<pin>/<variantId>/`): `turn-00/` (the starting Spec, required), `turn-<nn>/` (each
  turn's files before Keep or Discard), `head/` (the final kept head) and `rebase/<siteKey>/overlay.ts`. A Rebase
  record's `originalOverlayPath` (`head/overlay.ts`) and `regeneratedOverlayPath` resolve here and must not leave it;
  the original must exist, and the regenerated one must exist when `ok` is true.

## Records

- TurnRecord is the strict `TurnRecordSchema` of `../turn-log.ts`, with no `siteKey` (E1). `turnIndex` starts at 1;
  `turn-00` is a snapshot directory, not a record (E3).
- RebaseRecord carries a required `siteKey` (`DriverRebaseRecordSchema`, `records.ts`).
- Tool names are canonical (L5): one of the four I-10 names, MCP prefix stripped, or `other:<rawName>`.
- Keep: a turn is kept when the last `overlay_preview` was ok and a `spec_record` call was checked; the commit is
  attributed to the last checked `spec_record` input (E4). Otherwise the head is restored.
- `usage` is the token snapshot the engine recorded on the session (`sessions.get`) when it changed during the turn,
  else zeros.

## Engines

- `StartRigEngine` (`engine.ts`) starts an engine for a workspace and returns its rpc address. The driver opens every
  session itself over `@conciv/client` (`session.ts`): `sessions.create`, `sessions.model` with the pin, `chat.send`,
  then `chat.hydrate` for the tool calls.
- `composeEngine` (`engine.ts`) is the one composition both adapters use: the napl plugin as a config plugin
  directory, and the variant plugin object with the rig capture provider, which serves the stored
  `captures/<siteKey>/capture.json` of the turn's Site. The page builtins are not added: Variant mode removes every
  tool outside the Variant allowlist, so they would be inert.
- `liveEngines()` (`live-engine.ts`) is the production adapter: `createBackend` from `@conciv/backend-defaults/backend`
  with the `claude` harness and that composition. The published `@conciv/backend` `start` is not used because it takes
  plugins only by config entry and would drop the capture provider.
- Tests use the engine kit adapter in `test/utils/s01-driver/kit-engine.ts`, which calls the same `composeEngine`,
  with the scripted model.

## Verification

- `turbo run test --filter=@internal/spike-rig` with `NAPL_BIN` set: `test/unit/s01-driver` (names, check exit codes
  and messages, the Keep policy, usage, the smoke flags) and `test/it/s01-driver` (the scripted 3-turn Variant with its pin, `page_query`
  served from a stored capture, a discarded final turn, a stalled turn, hostile path segments, and the smoke command
  through `main.ts`).
- K-18 (D4): nothing under `src/s01` imports the Node process module or starts a process; the CLI is reached only
  through the harness. The check is the D4 grep in the 0.27 manifest, which must print nothing.
