# S-02 harness

## Overview

Measures what applying a stored overlay from the built extension costs a page: main-thread time, frames that show the
original before the replacement, DOM flicker, the `storage.local` read at document start, and the re-apply cost of a
single-page-app navigation. It runs the extension in `apps/extension/dist` (the prototype content script and the
overlay runtime), once with and once without, in Chromium at a 4x CPU throttle.

## Interface

```
node apps/spike-rig/src/s02/main.ts --runs-dir <dir> [--sites pilot|roster] [--slice-id <id>] [--only <siteKey,...>]
     [--cold <n>] [--warm <n>] [--settle-ms <n>] [--check-only] [--extension-dir <dir>] [--max-load <n>]
     [--quiet-lease] [--h19-approved]
```

- Build the extension first: `pnpm turbo run build --filter=@internal/extension`.
- `--sites pilot` (default) serves the three Sites in `fixtures/s02/pilot` from a loopback server on `*.test` hosts and
  makes every other host unresolvable, so no third-party page can load.
- `--sites roster` loads the twenty S-02 Sites of `spikes/_roster/sites-v1.json` with the overlays in
  `fixtures/s02/overlays`. It refuses to start without `--h19-approved`, because those are third-party pages.
- `--check-only` runs the applicability check alone: per Site it loads the page without and with the extension and
  reports whether the overlay changed anything the harness can see. Run it before a measured run.
- `--quiet-lease` writes `quietLease: true` into `manifest.json`. The harness does not grant a lease; the operator does.
- Output goes to `<dir>/<yyyymmddThhmmZ>-<slice id>/`: `manifest.json`, `result.json` (checked by
  `node apps/spike-rig/src/validate-run.ts <runDir>`), `summary.json` (every number per Site), `samples.json` (every
  load), `loadavg.json` (the 1-minute load average at the start and end of each Site) and `site-<key>.json`.

## What is measured

| quantity             | how                                                                                                                                                                                                                                                  |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| extension script ms  | CDP trace of the page, the merged length of main-thread events whose script is `chrome-extension://...` (evaluate, compile, function calls). Under the throttle it is already in throttled time.                                                     |
| added main-thread ms | `Performance.getMetrics` `TaskDuration` of the whole load with the extension minus without, paired and interleaved per load index, both sides traced. It also covers work the overlay causes in the page (style, layout) but is noisy on busy pages. |
| frames and flicker   | An animation-frame witness injected before page scripts samples probe states in every frame (60 per second when the page keeps up). A frame is `original`, `replaced`, `mixed`, `pending` (target not in the page) or `blank` (page hidden).         |
| storage read ms      | `timing.storageReadMs` that the content script reports to the worker, read after each load.                                                                                                                                                          |
| SPA re-apply ms      | For a Site with a DOM overlay on a single-page app, each scripted navigation step is traced the same two ways (script ms, and task time with minus without).                                                                                         |

Probes come from the overlay itself (`probes.ts`): each declared CSS property and each op gives a state to read from its
target. A calibration load without and one with the extension fixes the original and replaced value of each probe; a
probe that does not differ is dropped, and a Site with no differing probe is `UNDECIDED: overlay-no-effect`.

`original frames` of a load are the frames that show original content before the last replaced frame. `flicker ms` is
the longest stretch of such frames, measured to the first replaced frame after it.

## Predicates

`evaluate.ts` produces the four predicates of `_schema/s-02.result.schema.json`. A Site passes the main-thread test when
the p95 of its extension script ms is at most 16 and the median of its added main-thread ms is at most 16. The CSS-only
share counts loads with zero original frames over all CSS-only loads. Flicker is judged per Site on the p95 of its loads
and counted over all twenty Sites. SPA re-apply uses the same two-part test over every navigation of the SPA Sites with
a DOM overlay.

Counting predicates are three-valued: a Site that is `UNDECIDED` (contention, no effect, extension silent) counts as
unknown, and the predicate is `UNDECIDED` while the unknowns could still change the outcome. A run of fewer or more than
twenty Sites decides nothing: all four predicates are `UNDECIDED` and the summary is labelled non-binding.

A Site is `UNDECIDED: contention` when the 1-minute load average at its start or end, or after any load, reaches
`--max-load` (default 2.0).

## Invariants

- No third-party page loads in pilot mode: `--host-resolver-rules` maps `*.test` to loopback and everything else to
  `~NOTFOUND`.
- The overlay files in `fixtures/s02/overlays` are written from general knowledge of the Sites and are marked
  `verifiedAgainstLiveSite: false`. Run `--check-only` against the real Sites before trusting a measured run.
- Nothing is written outside `<dir>`. The browser profiles and the extension copy live in `<dir>/<runId>/.work` and are
  removed when the run ends.

## Verification

- `turbo run test --filter=@internal/spike-rig`: the analysis tests, the overlay set and the browser journeys that drive
  the CLI on the three fixture Sites.
- Known limits: the frame witness reads DOM state, it does not film the screen; the 60 s observer soak of the method is
  covered by the repeated navigation steps rather than a timed soak.
