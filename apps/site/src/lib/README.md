# lib

## Overview

Site helpers: fumadocs source loader, SEO and JSON-LD, OG image rendering, brand asset lookup, GitHub star count, the try-it session server functions and live widget mounting, and React media-query hooks.

## Invariants

- `mount-live-widget.ts`: the widget off the docs is `@conciv/app` with `@conciv/plugin-try-it` and the site's own `try-session` plugin (`try-session-plugin.ts`) composed in, all loaded by dynamic import.
- `try-session-plugin.ts`: provides try-it's `TrySession` contract; `start()` runs Cloudflare Turnstile (explicit render, action `turnstile-spin-v1`) and then `startTrySession`, and throws a `siteErrors` catalog error on every failure
- `mount-docs-demo.ts:mountDocsDemo`: the docs widget is the playground shell bound to the in-browser demo engine (script `docs/ask`); it never discovers or opens a socket to a localhost engine.
- `try-session.server.ts:readTryToken` (used by `getTrySession` and `/pair`): only reads the token cookie, which must parse as a UUID; it never mints one
- `try-session.functions.ts:startTrySession`: mints the token and sets its cookie only after `try-session.server.ts:verifyTurnstile` passes: siteverify `success`, action `turnstile-spin-v1`, and an allowed hostname; every refusal is reported to Sentry and no cookie is set
- `try-session.server.ts:writeTryCookie`: cookies are `httpOnly`, `secure`, `sameSite: 'lax'`, 24 h
- `try-state.ts:shouldAutoOpen`: auto-opens only when not dismissed, no `?try`, no widget present and `widgetOpen`
- `try-state.ts:readPanelToggle`: only a panel that was open and is now closed counts as a close (it clears `?try`, and dismisses the try session when not connected). The widget also reports `open: false` while it stays closed (the mascot moving, the engine login box open on the closed route); those change nothing
- `mount-live-widget.ts:mountLiveWidget` and `mount-docs-demo.ts:mountDocsDemo` return a teardown; `live-widget.tsx` runs it from its ref cleanup, so moving between the docs and the rest of the site swaps one widget for the other
- `mount-live-widget.ts`: `?try=1` appearing opens the panel and disappearing (Back) closes it; closing the panel removes `?try` with a replace navigation
- `og-limits.ts`: OG title is clamped to 70 chars, description to 140
- `brand-assets.ts:brandAssetUrl`: throws `No brand asset emitted for <path>` for an unknown asset
- `og-fonts.server.ts:loadOgFonts`: throws when a font asset fetch is not ok

## Side Effects

- `try-session.server.ts`: sets the `conciv-try-token` and `conciv-try-dismissed` cookies
- `mount-live-widget.ts:mountLiveWidget`: mounts the widget, subscribes to the router's `onResolved`, listens to `PANEL_TOGGLED_EVENT` on `window`, calls `dismissTry` and navigates to drop `?try`
- `star-count.server.ts:readStarCount`: the cached GitHub read behind `/api/stars`, with `authorization: Bearer` when the Worker secret `GITHUB_TOKEN` is set; the build and the page render never call it, the header asks `/api/stars` from the browser
- `og-fonts.server.ts:loadOgFonts`: `env.ASSETS.fetch` from `cloudflare:workers`
- `use-media-query.ts`, `use-reduced-motion.ts`: `matchMedia` change listeners

## Verification

- Run: `pnpm exec turbo run typecheck test --filter=site` and `pnpm lint` from the repo root (turbo builds the package and its dependencies first)
