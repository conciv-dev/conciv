# frontend-defaults/src/lib

## Overview

DOM and browser helpers: shadow root styling with fonts, host theme detection, the layout morph, focus lookup, hotkeys, quick-terminal search params and the panel open flag.

## Interface

- `shadow.ts`, `widget-styles.ts`: every app root gets the fonts on the document; a shadow root also adopts the one widget stylesheet and its CSS properties go to the document.
- `color-scheme.ts`: the host page's theme (scheme and skin).
- `morph.ts`: `morph({parts, change})`, the one animation of the panel, the launcher and the edge tab: a part on screen before and after a change moves from its old box to its new one (the panel docking or floating, the launcher moving with it), timed by `--chat-duration-slow` and `--chat-ease`; a part that appears or disappears and names a `hidden` box travels from or into that box (a docked panel and its foot into the edge tab, the tab through its edge), timed by `--chat-duration-slow` and `--chat-ease-in-out`. It animates the `translate` and `scale` properties only, so a part's own `transform` and transitions keep working. `captureMorph`/`playMorph` split it around a change that happens elsewhere; `playMorph` with no capture brings a part in that just mounted.
- `host-focus.ts`, `hotkey.ts`, `leave-screen.ts`, `widget-layer.ts`: focus lookup on the host page, hotkey parsing (`@tanstack/hotkeys`), Escape off a screen with no exit of its own (picture-in-picture, login: the session's panel, or the latest session's), the widget's z-index.
- `link.tsx`: `Link`, TanStack Router's `createLink` over the kit `Anchor`, the one element for every control a user clicks to go somewhere; a `Link` takes a kit button's look from the kit's `buttonClass`.
- `view-link.ts`: `viewLinkOptions(sessionId, view)`, the link to a session view (`/panel/$sessionId` for `chat`, else `/panel/$sessionId/$view`, both pushing a history entry), and `useSettingsExitLink()`, the link out of settings while the settings route matches (`viewLinkOptions` of its `sessionId` and its `from`, or `chat`), and `latestSettingsExitLink(router)`, the same link read from the settings match of the router's latest location (`router.matchRoutes(router.latestLocation)`), so it answers while settings are still opening.
- `modified-click.ts`: `opensElsewhere(event)`, a click the browser opens somewhere else (a modifier key or a button other than the primary).
- `session-search-schemas.ts`, `quick-search-schemas.ts`: the root route's search params (`open`, `sessionSearch`, `allProjects`) and the quick terminal's (`panes`, `focus`, `from`).
- `quick-search.ts`: the search for a pane layout, and `quickExitOptions(from)`, the link out of the quick terminal (`{href: from}`, or `/` with the panel closed), and `latestQuickExitOptions(router)`, the same link with the `from` of the `/quick` match of the router's latest location, so closing a quick terminal that is still opening returns to where it was opened.
- Media queries use `createMediaQuery` and `createPrefersDark` from `@solid-primitives/media`; the phone query is
  `PHONE_MEDIA_QUERY` in `@internal/frontend-app-api/lib/media-query`.

## Invariants

- `widget-styles.ts:widgetSheet`: es-toolkit `once`, so the page's `document` gets one sheet, made on first call; every widget root in it (widget, plugin overlays) adopts the same object; the picture-in-picture window makes and holds its own (`shell/pip.ts`) and no root carries the CSS text in a `<style>`; `@property` and `@font-face` stay in `document.head` (`registerWind4Properties`, `registerFonts`)
- `quick-search-schemas.ts:quickSearchSchema`: `panes` is a JSON array of `SessionId`s (the router's default search serializer); a malformed `panes` or `focus` falls back to `[]`/`0`
- `quick-search-schemas.ts:quickSearchSchema`: `from` is kept only as a same-origin path (`/` not followed by `/` or `\`), so a crafted URL can never send closing to another origin
- `../routes/__root.tsx:setShutter`: closed is represented by an absent `open` param, never `open=false`
- `morph.ts:playMorph`: does nothing under reduced motion; its animations carry no fill, so a part rests on its own styles when they end, and a new play cancels the part's running one

## Side Effects

- `morph.ts:playMorph`: Web Animations on each part (`translate`, `scale`, `visibility` while it travels from or into its hidden box) and a counter-`scale` on its children, plus a `translate` that starts each child where it was seen before the change and runs out to none, so a child that keeps its size while its box changes shape (the mascot in the 500px foot bar) leaves from where it was instead of from the box's middle
- `shadow.ts:styleRoot`: adds the fonts to the document for any root; for a shadow root it also sets `adoptedStyleSheets` to the widget sheet and adds the CSS properties to the document
- `color-scheme.ts:createHostTheme`: `MutationObserver` on `document.body` and `documentElement` class changes
- `../routes/__root.tsx:setShutter`: router navigation that replaces the history entry

## Verification

- Run: `pnpm exec turbo run typecheck test --filter=@internal/frontend-defaults` and `pnpm lint` from the repo root (turbo builds the package and its dependencies first)
