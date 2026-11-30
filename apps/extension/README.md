# @internal/extension

## Overview

Browser extension shell (Manifest V3, Chrome first) that applies stored overlays to pages before first paint. This is the
S-02 prototype and the T0 permission shape. The Hub, the side-panel chat (S-06) and store submission are not here.

## Interface

- `manifest.json` is the manifest without its version; `build` adds the package version.
- No install-time host access: `host_permissions` is absent and `optional_host_permissions` holds `https://*/*` and
  `http://*/*`, to be requested per site from the side panel at the user's gesture. `permissions` are `storage`,
  `scripting`, `sidePanel` and `activeTab`. The side panel is `sidepanel.html`.
- The service worker keeps variants in `chrome.storage.local` under `variants` and one `site:<host>` key per host, so a
  page load reads only the keys for its own host. It registers one `document_start` content script in the isolated world
  for the match patterns of enabled variants, with `overlay-runtime.global.js` (the C-02 IIFE) then `content.js`.
- The content script inserts a guard (`html { opacity: 0 }`) synchronously, reads the host keys once, applies the
  overlay, removes the guard, and after the page settles reports `overlay.applied` (op health, timing) to the worker.
  `GUARD_CAP_MS` (100) bounds how long the page may stay hidden if the read stalls.
- Messages (a subset of I-03): `variant.put`, `variant.remove` and `health.get` are accepted from extension pages only;
  `overlay.applied` only from content scripts. Every message is validated on receipt and a variant overlay with
  `OverlaySchema` before it is stored.

## Invariants

- Private to conciv and never published. `build` (`scripts/build.ts`, Vite) writes `dist/`; no minification, no `eval`, no
  `new Function` (zod's code-generation probe is cut out of the bundle and the build fails if either string appears).
- No `<all_urls>` anywhere. The extension never fetches or runs remote code.
- `@types/chrome` is the only extension-specific dependency.

## Side Effects

- `build` writes `dist/`.
- `test/it` launches Chromium with the built extension and a loopback fixture server on `*.test` hosts. The test copy of
  `dist` gets `host_permissions` for `http://*.test/*`: `chrome.permissions.request` waits for a prompt that headless
  Chromium cannot show, so the grant is made the way the user's click would.

## Verification

- Typecheck and lint: `pnpm turbo run typecheck --filter=@internal/extension` at the repo root, then `pnpm lint`.
- Tests: `pnpm turbo run test --filter=@internal/extension`; the browser journeys alone: `pnpm --filter @internal/extension test:e2e`, which rebuilds `dist` first so a stale build is never tested.
- Known limits of the prototype: the permission prompt and the side-panel button are not exercised by a test; a
  single-page app reports health after load and on later changes only; two registered patterns that overlap would inject
  twice; icons, the Site-category denylist and preview/capture messages are not built.
