# S-08: capture sanitiser

## Question

Does the capture sanitiser keep credentials and personal data out of captures without removing the context the agent
needs?

## Method

A corpus of 30 pages: local fixtures, plus five real sites reached with test logins. Plant known secret values in them:
passwords, forms filled in advance, hidden CSRF fields, email addresses, card-shaped numbers, tokens in URLs; some go
into `textarea`, `contenteditable`, `select` and cross-origin `iframe` elements too. Capture every page without a
screenshot, then with one at device pixel ratio 1 and at 2. Grep the capture JSON for the planted values. OCR each
screenshot payload and search that text. As a power control, OCR the raw unmasked bitmap too. Count visible text nodes
redacted by mistake.

## Pass thresholds

No planted value appears in a capture JSON. OCR finds none in a masked screenshot, provided that OCR recovers at least
0.95 of the visible plants from the unmasked control (if not, tune OCR and rerun before reading anything). At most 0.05
of visible text nodes may be redacted wrongly. Every one of the 30 captures weighs at most 750000 bytes.

## Runner command

None yet; no runner is scaffolded. A run uses the generic result envelope. Unmasked bitmaps stay in the run directory.

Run output: `$RUN/evidence/spikes/S-08/runs/<runId>/` outside the repo, with `runId = <UTC yyyymmddThhmmZ>-<slice id>`. It holds `manifest.json` (see `_schema/run-manifest.schema.json`) and a finished run adds `result.json`.
