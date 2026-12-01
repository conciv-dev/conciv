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
- `--max-load <n>` is the contention bound, a finite number above 0.
- Flags take a space or an `=` form (`--cold 3`, `--cold=3`). `--cold`, `--warm` and `--settle-ms` are whole numbers, 0 or
  more. An unknown flag, a flag given twice, a switch given a value, a missing or empty value and any malformed number is a
  usage error (exit 2): nothing is launched or written.
- `--quiet-lease` writes `quietLease: true` into `manifest.json`. The harness does not grant a lease; the operator does.
- Output goes to `<dir>/<yyyymmddThhmmZ>-<slice id>/`: `manifest.json`, `result.json` (the shape of
  `spikes/_schema/s-02.result.schema.json`, checked by `node apps/spike-rig/src/validate-run.ts <runDir>`), `summary.json` (every number per Site), `samples.json` (every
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

After each SPA navigation step the same probes are read once more. A step whose probes do not all show the replaced
state is not re-applied (`reapplyNotApplied`), and a Site with one reads `UNDECIDED: overlay-not-applied`.

`original frames` of a load are the frames that show original content before the last replaced frame. `flicker ms` is
the longest stretch of such frames, measured to the first replaced frame after it.

## Predicates

`evaluate.ts` produces the four predicates of `spikes/_schema/s-02.result.schema.json`. A Site passes the main-thread
test when the p95 of its extension script ms is at most 16 and the median of its added main-thread ms is at most 16. The
CSS-only share counts loads with zero original frames over all CSS-only loads. Flicker (the longest stretch of frames
showing original content before the replaced frame, from the frame witness, not a DOM-only count) is judged per Site on
the p95 of its applied loads and counted over all twenty Sites, CSS-only Sites included. SPA re-apply uses the same
two-part test over every navigation of the SPA Sites with a DOM overlay.

A predicate is `true`, `false` or `UNDECIDED`, and never `true` over missing, failed or short data. Every `UNDECIDED`
carries named reasons: `summary.json` lists them per predicate and `result.json` repeats them in `notes` (the result
schema is strict, so they cannot be a field).

| reason                | when                                                                                                                                                                                                                                                        |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `trace-missing`       | a measured load or navigation has no readable trace (no stream, not JSON, no timeline event: a `ph: "X"` event with `ts` and `dur`). Recorded as `traceMissing`, never as 0 ms of script.                                                                   |
| `overlay-not-applied` | a with-extension load never reported `appliedAtMs`, or a SPA navigation step ended with its probes not in the replaced state (`reapplyNotApplied`). A load is left out of the cost samples and counted as `notApplied`; main-thread and SPA read UNDECIDED. |
| `short-sample`        | fewer loads than the run configured (`--cold` + `--warm`; 20 by default, the result schema limits): main-thread: fewer loads; flicker: fewer applied loads; SPA: a SPA Site with fewer loads times its navigation steps.                                    |
| `low-cadence`         | an applied load of the flicker or CSS-only predicate whose median witness interval exceeds 20 ms (`MAX_FRAME_INTERVAL_MS`, a provisional floor) or is unknown. `medianFrameMs` is recorded per load.                                                        |
| `navigation-failed`   | a SPA navigation step did not run or changed nothing.                                                                                                                                                                                                       |
| `sites-undecided`     | a Site is itself `UNDECIDED` (contention, no effect, extension silent) and could still change a count.                                                                                                                                                      |
| `incomplete-run`      | the run has other than twenty Sites. Every predicate is `UNDECIDED` and the result is labelled non-binding.                                                                                                                                                 |

Any Site in a predicate's decision set with a `trace-missing`, `overlay-not-applied`, `short-sample` or `low-cadence`
fault makes the whole predicate `UNDECIDED`, even if other Sites would fail it: an instrument fault voids the reading. The reasons then also list `site-failed:<siteKey>` for each Site that failed on its own data, so the failure is not lost.

A run whose `--cold` and `--warm` differ from the result schema limits (10 and 10) derives its floors from what it was told
to measure, writes both counts to `summary.json` as `limits`, and is labelled `NON-DEFAULT LOADS ... not binding`: the
strict result schema cannot carry other counts.

A result is labelled `NOT-LIVE: <n> of <m> overlays are not verified against the live Site, so this result is not
binding` when any Site's overlay has `verifiedAgainstLiveSite: false`. The label is in `notes` and `summary.json`.

A Site is `UNDECIDED: contention` when the 1-minute load average at its start or end, or after any load, reaches
`--max-load` (default 2.0).

## Ratified decisions

- flicker scope: all 20 Sites count, and a Site passes when 18 of the 20 pass. CSS-only overlays count among the
  20 (`SITES_REQUIRED` and `SITE_COUNT` in `model.ts`).
- main-thread predicate: a Site passes only when both hold: the p95 of its trace-attributed extension script time is
  at most 16 ms, and the median paired whole-load difference (with minus without) is at most 16 ms.
- frame metric: the 60 fps DOM-state frame witness stands in for pixel video. A load whose witness cadence is too
  low to read (median interval above 20 ms, or unknown) reads `UNDECIDED` (`low-cadence`), never pass.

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
