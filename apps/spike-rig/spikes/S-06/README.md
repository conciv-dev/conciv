# S-06: side panel with a content-script page bridge

## Question

Can the conciv app live in an extension side panel, with element picking, capture and preview reaching the content
script, and no interference from the page's own CSP?

## Method

Put the app in the browser's side panel and back its grab provider with a content-script bridge. Use 10 sites, four of
them with a strict CSP plus Trusted Types. Log CSP errors from the console, the bridge round-trip time, and whether the
app's styles survive in the panel. A Firefox repeat happens later, when a Firefox build exists.

## Pass thresholds

All 10 Chrome sites complete pick, capture and preview. The extension causes 0 CSP violations. Round trip p95 is at most
300 ms. Firefox needs 8 of 10 sites and is judged once a Firefox build exists.

## Runner command

None yet; no runner is scaffolded. A run uses the generic result envelope.

Run output: `$RUN/evidence/spikes/S-06/runs/<runId>/` outside the repo, with `runId = <UTC yyyymmddThhmmZ>-<slice id>`. It holds `manifest.json` (see `_schema/run-manifest.schema.json`) and a finished run adds `result.json`.
