# S-02: overlay apply cost and flicker

## Question

Does applying a per-site overlay from the extension at document start stay inside the main-thread and flicker budgets
on real pages, including single-page apps?

## Method

- 20 sites, 10 static and 10 SPA, each with a hand-written overlay, half CSS-only and half DOM-changing.
- Per site, 10 cold loads and 10 warm loads, once with the extension and once without, driven by Playwright (extension
  loaded) under a 4x CPU throttle on one fixed profile.
- Performance traces give added main-thread time; 60 fps recordings give frames showing original then replaced content
  and the length of DOM flicker. Also time the `storage.local` read made at document start, and the cost of
  re-applying the overlay on every SPA navigation.
- Runs need the machine to be otherwise idle: the manifest sets `quietLease: true`, and a site measured while the
  1-minute load average was >= 2.0 is `UNDECIDED`.

## Pass thresholds

Every number below is checked per run. Extra main-thread time, p95: at most 16 ms, and that must hold on at least 18
of the 20 sites. CSS-only loads: no replaced frame in at least 0.95 of them. Flicker on DOM-changing overlays: at most 100 ms, on at least 18
sites. SPA navigation re-apply, p95: at most 16 ms.

## Runner command

Not in the tree yet. Runners go under `src/s02/`. The result is validated by `_schema/s-02.result.schema.json`.

Run output: `$RUN/evidence/spikes/S-02/runs/<runId>/` outside the repo, with `runId = <UTC yyyymmddThhmmZ>-<slice id>`. It holds `manifest.json` (see `_schema/run-manifest.schema.json`) and a finished run adds `result.json`.

Check: `node apps/spike-rig/src/validate-run.ts <runDir>`.
