# Capture procedure

Audience: the capture runner (`apps/spike-rig/src/capture`) and whoever reviews its output. One capture set is made per
roster Site used by S-01, 12 in all, before prompts are written and before any model runs. Prompt authors, the driver
and the Rebase renders all read from this one stored set, never from the live Site.

## Preconditions

| id  | precondition                                                                                                 | otherwise                                                                                                                                            |
| --- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1  | The roster check has no FAIL, and every S-01 Site has `robotsAllowsPath` true                                | the runner stops. Loading third-party pages needs the product lead's approval (H-19), and the roster's robots fields are filled in only by that step |
| P2  | A Site with `needsLogin` true has test-account credentials supplied by a human through environment variables | that Site is `held: H-05`. Its Variant (v4 by default) is held, and the others proceed                                                               |
| P3  | The sanitiser (`captureDocument`) is available at a recorded version                                         | the runner stops                                                                                                                                     |

Until P1 holds, the runner is exercised only on local fixture pages served from a `*.test` hostname. Their manifests carry
`origin: "fixture"`, and a fixture capture never counts toward this corpus.

## Browser settings

One Chromium build through Playwright, version recorded, with these fixed for every Site:

- viewport 1280 by 800, device scale factor 1, locale `en-US`, timezone UTC, light colour scheme, reduced motion;
- a fresh profile with an empty cache and no extensions, except the session cookies a login Site needs;
- the same user-agent string for all Sites (the browser default, recorded);
- no scrolling before capture, so the first viewport is the one every later stage sees.

## Steps per Site

1. Navigate to the roster `url`. Wait for the `load` event, then until the document has had no mutation for 1500 ms,
   with a 30 s ceiling. If the ceiling is hit the Site is marked `slow` and the runner keeps what it has.
2. Leave consent banners and similar overlays exactly as the page shows them. An end user sees them and may ask to hide
   them. If a full-viewport blocker covers the page so that nothing behind it is usable, set `obstructed: true`.
3. Record `finalUrl` after redirects. If its registrable domain differs from `siteKey`, stop and mark the Site `drifted`.
4. Write the page snapshot (`snapshot.mhtml`), taken from the same moment as the next step.
5. Run the sanitiser on the live document with no pick, producing `capture.json` for the page.
6. Close the context. For a login Site, the session is discarded and no cookie or token is written anywhere.
7. Later, once prompts exist, produce one `prompts/<promptId>.json` per prompt that has a pick. Each is the same
   sanitiser run over the stored snapshot, loaded offline, with the pick element given. It is not a fresh visit.
8. Write `manifest.json` and evaluate the gates below.

## Gates

| id  | gate                 | pass condition                                                                                                                                                                                                                        |
| --- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G1  | Capture is valid     | `capture.json` parses with `CaptureSchema`, the whole object is at most 750000 bytes and the outline at most 204800                                                                                                                   |
| G2  | No leaked secrets    | a scan of every `capture.json` for email addresses, Luhn-valid card numbers, bearer tokens and the test account's own address finds 0 hits. The scan result is printed. The sanitiser's redaction counts are copied into the manifest |
| G3  | Snapshot is complete | the snapshot opens offline with all network blocked, and the first viewport is not blank: at least 5 % of pixels differ from the page's most common colour                                                                            |
| G4  | Render is stable     | two renders of the unmodified snapshot, each in a fresh browser context at 1280 by 800, differ by a pixel ratio of at most 0.002 by `@blazediff/core` with threshold 0.1, the function item d uses, at one tenth of its limit         |
| G5  | Page is usable       | `obstructed` is false                                                                                                                                                                                                                 |
| G6  | Picks resolve        | every pick in the corpus matches exactly one element in the stored snapshot, and that element intersects the first viewport. A pick whose element is in a `sensitive` entry of the capture fails                                      |
| G7  | Identity is recorded | the manifest holds the sha256 of `capture.json`, of the snapshot and of every `prompts/<promptId>.json`                                                                                                                               |

A Site that fails G1 to G5 before the lock is replaced by the next candidate of its category (the reserve list is in
`spikes/_roster/README.md`), the roster is regenerated, the roster check re-run, and its prompts are written again from
the new capture. A `drifted` Site is replaced the same way, and `slow` is information only. After the lock a failure is
handled by `exclusions.md`, section 2a.

## What a Rebase "fresh capture" means in S-01

S-01 does not re-visit live Sites. The fresh capture for Rebase is a new sanitiser run, with no pick, over the stored
snapshot of that Site, made at Rebase time. It is the same page by construction, so a regeneration that differs from the
original can only differ because of the Variant Spec and the agent, not because the Site changed. This is a deliberate
simplification: Site drift is S-03's question, not S-01's.

## Output layout

Under the run evidence directory for S-01 (`evidence/spikes/S-01/runs/<runId>/`, outside the repository):

```
captures/<siteKey>/capture.json
captures/<siteKey>/snapshot.mhtml
captures/<siteKey>/manifest.json
captures/<siteKey>/prompts/<promptId>.json
```

`manifest.json` holds: `siteKey`, `url`, `finalUrl`, `capturedAt`, `origin` (`live` or `fixture`), browser name and
version, viewport, sanitiser version, `capture.json` bytes and sha256, snapshot bytes and sha256, the redaction counts,
`obstructed`, `slow`, `drifted`, an account label for login Sites (a label, never a credential), the sha256 and bytes of
every `prompts/<promptId>.json`, and one entry per gate G1 to G7 with `pass`, `fail` or `not-applicable`.

Snapshots and captures of login Sites hold page content and are never committed or copied out of the run directory. The
sha256 of every `capture.json`, every `snapshot.mhtml` and every `prompts/<promptId>.json` goes into the lock file
(`corpus-format.md`), and `scripts/corpus-check.ts --captures <dir>` checks the stored files against it, so that nobody can swap
a capture, a snapshot or a per-prompt capture after the lock.
