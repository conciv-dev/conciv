# @internal/plugin-napl

## Overview

NAPL bridge: the napl driver, the Variant workspace template and the two spec tools (`spec_context`, `spec_record`).
The package is private. Its engine part is `src/napl.ts`, a `Plugin.define` from `@conciv/backend-plugin-api/effect`
exported as `.` and `./server`. The driver (`./driver`) and the template (`./workspace`) are plain Node modules that a
rig or a plugin imports directly.

## Invariants

- The driver spawns the napl binary with `execFile(bin, argv, {cwd, shell: false})` and nothing else. It never runs
  `git` and never runs a shell. `cwd` is the workspace root; the driver never passes `--workspace`.
- A napl refusal is data: exit code, stdout, stderr, parsed `json` and `naplOutcome` come back in a `NaplResult`. A
  binary that cannot start, or a call that outlives `timeoutMs` (default 60000), rejects instead.
- `naplOutcome` is the `outcome` token napl printed, verbatim. napl prints failures as one JSON document, on stdout
  for the compiler verbs and on stderr for `q`; the driver reads stdout first and stderr second. `commit` prints no
  top-level outcome, so the driver reports the first module outcome that is not `success`, else `success`.
- Every token the binary has been seen to print is in `NAPL_OUTCOMES` (`src/driver.ts`) and in this list:
  `success`, `initialized`, `already_initialized`, `staged`, `would-stage`, `plan`, `applied`, `installed`, `usage`,
  `stale-input`, `base-output-changed`, `write-conflict`, `lock-contended`, `invalid-candidate`, `invalid-receipt`,
  `mapping-integrity`, `resource-limit`, `unsupported-version`, `store-integrity`, `io-error`, `edit-mismatch`,
  `reference-unresolvable`, `prompt-invalid`, `query-error`, `prompt-error`, `prompt-stale`, `check-usage`, `blocked`,
  `prerequisite`. A test fails if one is missing here. The refusals an amendment meets are `invalid-candidate` (exit 20:
  a claim names a line, file or range the bytes cannot carry) and `mapping-integrity` (exit 22: the module or the
  prompt does not parse). `usage` is exit 2; `query-error` is `q` with no or a bad filter.
- The target is always `typescript`. napl's default target is `rust`, so every verb that takes a target gets it from
  the driver (`status typescript`, `add --target typescript`, `restore typescript`).
- `add` writes the claims as napl's YAML map to `<cwd>/.napl-tmp/attribution-<uuid>.yaml`, passes it with
  `--attribution`, and removes the file in a `finally`. No claims means no file and no flag. A claim file that is
  absolute, climbs with `..` or holds whitespace or a backslash is refused before napl runs (`TypeError`), and the
  `spec_record` input schema refuses it too. napl accepts two forms: nothing (a probe), one entry per
  claim it lists as not carried across the edit, or a complete map as long as the record. A map that is neither (the
  surviving claims with the dead one dropped) is refused as `invalid-candidate`. On a deletion, re-anchor the deleted
  sentence's claim with a one-entry map; do not drop it. The driver cannot express `law` or `whole` claims.
- `add({check: true})` runs `napl add --module <m> --target typescript --check`. It reports `would-stage` and writes
  nothing: the head, `.napl` and the working files are byte-equal afterwards (tested).
- `head()` is `napl status typescript`'s `head`, `null` before the first commit. `commit({message})` installs every
  staged record and, when `message` is given, attaches it to each new transition as a napl note, because `napl commit`
  has no message flag. `notesAdd({ref, json})` is `napl notes add --to <ref> --note <JSON text>`.
- `restore({target: 'typescript', apply})` repairs generated files only. It rewrites `src/overlay.ts` to the committed
  bytes and leaves an edited `variant.napl` as it is (observed, tested). A caller that must discard prompt edits reads
  the committed prompt: `show()` gives the snapshot, `show(<state>)` gives `body.prompt`, `catFile(<that hash>)` prints
  the bytes.
- `blame`, `query` and `show` pass napl's own documents through. `q` without `--working-tree` reads committed state for
  napl's default target (`rust`), so a typescript module shows no files and no outline there; use `--working-tree`.
- The Variant workspace (`createVariantWorkspace`) is `<root>/<variantId>/` with `variant.napl` (module `variant`,
  target `typescript`, one seed sentence naming the site), `src/overlay.ts` (typed `Overlay` import, empty overlay),
  `package.json` (`@internal/overlay` as `file:<overlayPackageDir>`), a strict `tsconfig.json`, `.gitignore`, and a
  `node_modules/@internal/overlay` symlink that stands in for the install. It then runs `init`, `add` and `commit`.
  napl's exported-binding rule needs the explicit `Overlay` annotation: an inferred type is refused. The three files
  `napl init` scaffolds (`CLAUDE.md`, `AGENTS.md`, `napl-agents.md`) are removed, so napl's own agent doctrine does not
  reach a session that runs in the workspace. A second `init` inside an existing workspace reports
  `already_initialized` and the template refuses to continue. `variantId` must be a plain directory name and `siteKey` a
  lowercase dotted hostname; both are checked before anything is written.
- napl derives `src/lib.rs` (`pub mod overlay;`) for the typescript target, and `restore` removes it again. It is not a
  module output and does not affect `tsc`.
- A workspace is in Variant mode when `variant.napl` exists at its root. `spec_record` runs the check only and returns
  `checked` (napl `would-stage`) or `refused` (napl's outcome, with napl's detail as tool text). It never stages or
  commits. Outside Variant mode it fails with a tool error.
- `spec_context` reads the prompt of one module (the only module when `module` is omitted). `prompt` is the body after
  the frontmatter, normalised the way napl counts lines. `sections` come from napl's own outline: one per heading,
  plus a `preamble` for lines before the first heading; ids are the heading slug. Line pairs are 1-based and inclusive
  body lines, the same numbers a claim's `promptLines` takes. A prompt with a docs fence is refused until napl exposes
  its semantic body.
- The spec tools are direct tools (`codemode: false`) in the `spec` namespace, so the agent sees `spec_context` and
  `spec_record`. Both tools validate their input with the contract schemas in `src/contracts/tools.ts`;
  `spec_record` additionally requires every claim file to be relative with no `..` segment.
- Plugin options: `bin` (default `process.env.NAPL_BIN`, else `napl` on `PATH`) and `timeoutMs`.

## Side Effects

- `build` script (`package.json`): writes dist/
- The driver runs the napl binary in the workspace it was given and writes `.napl-tmp/` there for the length of an
  `add`. `createVariantWorkspace` creates the workspace directory and writes into it.

## Verification

- `NAPL_BIN=<absolute path of a built napl binary> turbo run test --filter=@internal/plugin-napl` (the package's
  `turbo.json` passes `NAPL_BIN` through and hashes it). With `NAPL_BIN` unset or pointing at nothing the suite fails
  with `NAPL_BIN missing`; it never skips.
- `turbo run typecheck --filter=@internal/plugin-napl`, then `pnpm lint` and `pnpm format` at the repo root.
- The tests start napl for real: the driver and the template in `test/it/driver.it.test.ts` and
  `test/it/workspace.it.test.ts`, and the tools through the conciv engine in `test/it/spec-tools.it.test.ts`. The
  contract schemas have their own tests in `test/unit`.
- The template's type check runs `tsc --noEmit` on a generated workspace. The test points `@conciv/grab/capture` at its
  source through a test-only tsconfig, so `@conciv/grab` need not be built first.
