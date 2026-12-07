# frontend-defaults/src/lib

## Overview

DOM and browser helpers, and the small `Badge` label: shadow root styling with fonts, host theme detection, draggable launcher position, focus lookup, hotkeys, quick-terminal search params and the panel open flag.

## Interface

- `shadow.ts`, `widget-styles.ts`: every app root gets the fonts on the document; a shadow root also adopts the one widget stylesheet and its CSS properties go to the document.
- `color-scheme.ts`: the host page's theme (scheme and skin).
- `draggable-position.ts`, `draggable-physics.ts`: the launcher's drag, a port of the TanStack Devtools floating trigger, and the pure geometry, throw physics and stored placement schema behind it.
- `host-focus.ts`, `hotkey.ts`, `leave-screen.ts`, `widget-layer.ts`: focus lookup on the host page, hotkey parsing (`@tanstack/hotkeys`), Escape off a screen with no exit of its own (picture-in-picture, login: the session's panel, or the latest session's), the widget's z-index.
- `link.tsx`: `Link`, TanStack Router's `createLink` over the kit `Anchor`, the one element for every control a user clicks to go somewhere; a `Link` takes a kit button's look from the kit's `buttonClass`.
- `view-link.ts`: `viewLinkOptions(sessionId, view)`, the link to a session view (`/panel/$sessionId` for `chat`, else `/panel/$sessionId/$view`, both pushing a history entry), and `useSettingsExitLink()`, the link out of settings while the settings route matches (`viewLinkOptions` of its `sessionId` and its `from`, or `chat`), and `latestSettingsExitLink(router)`, the same link read from the settings match of the router's latest location (`router.matchRoutes(router.latestLocation)`), so it answers while settings are still opening.
- `badge.tsx`: `Badge`, the small caps label the composer pill rows and the plugins list show. An `inline-flex` frame with `pad-optical-1.5` and its own `text-chat-micro` line height, and the label in a `text-cap-box` span, so the capitals sit in the middle and its size never follows the parent's line height. Kept out of `settings/settings-ui.tsx` so the chat pane does not load the settings form stack.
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
- `draggable-physics.ts:parsePlacement`: anything that is not a preset string or a valid placement reads as `undefined`, so the configured position wins; percents outside 0 to 100 are rejected

## Side Effects

- `draggable-position.ts:createDraggablePosition`: reads and writes the placement (a corner, a free spot as a percent of the free space, or a hidden edge, as JSON; a stored preset string from before still reads as that corner) under `storageKey` through `readStorage`/`writeStorage` from `@conciv/ui-kit-system`; window pointer and Escape listeners; pointer capture on the pressed launcher; a Web Animations settle or throw on release, skipped under reduced motion
- `shadow.ts:styleRoot`: adds the fonts to the document for any root; for a shadow root it also sets `adoptedStyleSheets` to the widget sheet and adds the CSS properties to the document
- `color-scheme.ts:createHostTheme`: `MutationObserver` on `document.body` and `documentElement` class changes
- `../routes/__root.tsx:setShutter`: router navigation that replaces the history entry

## Verification

- Run: `pnpm exec turbo run typecheck test --filter=@internal/frontend-defaults` and `pnpm lint` from the repo root (turbo builds the package and its dependencies first)
