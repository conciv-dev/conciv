# S-04: napl accepts the typed overlay

## Question

Does napl's existing TypeScript target accept the overlay file as an exported typed constant over many amendments? Is
attribution kept for untouched ops, and does a rewritten op demand fresh attribution? Does `napl restore` bring both the
prompt file and the overlay file back to the committed head?

## Method

- Real napl binary, 3 variant workspaces, 30 scripted amendments each (inserts above, in-place rewrites, op deletions),
  so 90 steps. Each step: add with attribution and check, commit, then query sections, run blame, and run `tsc --noEmit`.
- Scripted amendments carry ground truth for the sentence-to-line map, so every comparison is mechanical.
- 10 discard cases: edit both files without committing, run `napl restore` with apply, compare both files byte for byte
  with the head. Fallbacks in order: print the head's prompt blob with `napl cat-file`, then re-hydrate from a remote
  head. Record whether a fallback was used.

## Pass thresholds

0 mapping-integrity or invalid-candidate outcomes on valid input; 1 (all) of untouched ops keep their mapping; >= 0.95 of
sections map the right sentence to the right lines; `tsc` clean on 90 of 90 steps; 10 of 10 discard cases byte-equal.

## Runner command

`NAPL_BIN=<absolute path of a built napl binary> node apps/spike-rig/src/s04/main.ts --runs-dir <dir> [--run-tag <tag>]`. The runner is in `src/s04/` (`main.ts` loads `cli.ts` through vite, `runner.ts` drives napl). The napl binary's sha256 goes in the manifest as `naplBinSha256`.
Schema: `_schema/s-04.result.schema.json`.

Run output: `$RUN/evidence/spikes/S-04/runs/<runId>/` outside the repo, with `runId = <UTC yyyymmddThhmmZ>-<slice id>`. It holds `manifest.json` (see `_schema/run-manifest.schema.json`) and a finished run adds `result.json`.

Check: `node apps/spike-rig/src/validate-run.ts <runDir>`.
