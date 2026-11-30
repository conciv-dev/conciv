# spike-rig/src/x03

## Overview

The agent part of X-03 stage A (reconciler fold quality, post-hoc path): a consent-gated exporter of Prompt Events (I-09
subset), a reconcile call that goes through the engine, a replay harness over a fresh Variant workspace, blind rater
packets, Cohen's kappa and the stage A scorer that writes a run `validate-run.ts` accepts. Entry: `main.ts`
(`node apps/spike-rig/src/x03/main.ts <export|replay|packet|score> [flags]`, which loads `cli.ts` through Vite as
`src/s04/main.ts` does). The real run is held (H-X03); nothing here reads a real store unless a human names one.

## Invariants

- No default store. `export` takes `--store <dir>` and nothing else supplies one: no home directory, no `.claude` path
  is read by default. The store is a directory of Claude Code transcript files (`**/*.jsonl`, the files conciv's claude
  harness history reads); a prompt is a human `user` record that is not a tool result, sidechain, meta record, compact
  summary, machinery-only text or an interruption notice.
- Consent first (I-09 §2). `checkConsent` runs before the store is opened. A missing, unreadable, non-JSON, wrong-scope,
  future-dated or expired consent file exits 3 with `consent-missing: <reason>` and writes nothing. `Store` needs the
  branded `Consent` that only `checkConsent` returns, so no reader takes a path alone.
- Output: JSONL, one `PromptEventCapture` per answered prompt, written only to `--out`, which must not sit inside any git
  working tree (exit 4 `output-inside-repo`) and must not be, or sit inside, the store directory or the consent file, both
  compared after following symlinks (exit 5 `output-on-owner-file`, nothing written). The file is written to `<out>.partial` and renamed, so a failed run leaves
  nothing. Stdout is the one JSON line `{exported, skippedOversize, skippedNoTranscript}`; stderr says
  `UNDECIDED: needs consented store` while fewer than 200 events are exported.
- Pseudonymity: `principalId` = HMAC-SHA256(`--salt`, owner), `workspaceId` = `ws-` plus 16 hex of HMAC(`--salt`,
  project directory name), `id` is a ULID built from the prompt time and an HMAC of session and record ids, so a rerun
  writes identical bytes. `--salt` needs at least 16 characters. `transcriptRef` is `<sessionId>#<record uuid>`. The
  project directory name (it encodes the home path) never reaches an output field. `harness.model` is kept only when it
  matches `[A-Za-z0-9._:-]{1,64}` after `@` becomes `-`; any other model id (a path, a Windows path, an over-long id)
  is written as `redacted-model`.
- A prompt record that appears in two transcript files (a resumed session copies earlier lines) is exported once, by its
  record uuid. Each copy is classified first and the most complete one wins (exported over oversize over
  no-transcript), so a truncated copy that sorts first never hides an answered prompt.
- Counts: `skippedOversize` is a text over 8192 UTF-8 bytes (never truncated); `skippedNoTranscript` is a prompt with no
  assistant record after it, or one with no uuid or time. Prompts that are not human prompts are not counted.
- Exit codes: 0 ok, 1 a written run failed `validate-run`, 2 usage, 3 consent-missing, 4 output-inside-repo, 5 output-on-owner-file.
- The reconcile call is `Ask = (request) => Promise<string>`. Tests build it from `createEngine` and `TestLLM`
  (`test/utils/x03/engine-ask.ts`, a fresh session per call). The model answers with one JSON proposal
  (`decision`, `supersedes`, `sentence`, `attribution`); anything else is recorded as an error, not a proposal.
- Diffs are rebuilt from the Edit, Write and MultiEdit tool calls after the prompt, with project-relative paths. Git
  history is not read.
- Replay folds a session's recorded amendments (keep appends, supersede removes what it names, an identical sentence
  replaces its earlier copy), writes them into one fresh Variant workspace as sentences plus a deterministic stand-in
  overlay (one op line per sentence, keyed by a digest of its edits and attribution), runs napl `add` and `commit`, and
  reads the head. Equal recorded amendments give an equal head; a changed sentence, edit or decision gives another.
  `compareReplays` reports `headEqual` and `specEqual` (sentences compared lowercase, whitespace-collapsed, without final
  punctuation, as sets); the two replays of one session are two model runs, and `specEqual` is the semantic proxy that
  `replay_equal_share` reads unless a hand check (`handChecked`) overrides it.
- `replay` writes `replays.json`, one `{sessionId, headEqual, specEqual, handChecked: null}` per session, and prints the
  one fifth of sessions (rounded up, seeded) that a human checks by hand; the human sets `handChecked` to true or false
  there, and `score` lets it override `specEqual`.
- Rater packets hold prompt, diff, spec before, decision, superseded sentences, the proposed sentence and attribution
  under opaque `item-NNN` names in a seeded order per rater. Nothing names a model, session, event or run. The key file
  `packet-key.json` maps names to event ids and is never sent to a rater. The rubric wording is a draft for the human.
- Kappa is unweighted Cohen's kappa on the 1 to 5 scores; it is `null` (UNDECIDED) when chance agreement is 1.
- `scoreStageA`: with fewer than 200 amendments every predicate is UNDECIDED (the partial values go in `notes`); a
  predicate with missing input is UNDECIDED; the exit is fail over UNDECIDED over pass, as `validate-run.ts` derives it.

## Side Effects

- `export` writes `--out`. `replay` runs napl in workspaces under `--root`. `packet` writes `packet-A.json`,
  `packet-B.json` and `packet-key.json`. `score` writes `manifest.json` and `result.json` in `<runs-dir>/<runId>`.

## Verification

- `turbo run test --filter=@internal/spike-rig` with `NAPL_BIN` set and passed through to the test task (the replay tests
  fail with `NAPL_BIN missing` otherwise; they never skip). Tests use only `fixtures/x03/**`.
- `turbo run typecheck --filter=@internal/spike-rig`, then `pnpm lint` and `pnpm format` at the repo root.
