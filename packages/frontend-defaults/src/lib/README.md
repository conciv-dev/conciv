# frontend-defaults/src/lib

## Overview

DOM and browser helpers, and the small `Badge` label: shadow root styling with fonts, host theme detection, the layout morph, focus lookup, hotkeys, quick-terminal search params and the panel open flag.

## Interface

- `shadow.ts`, `widget-styles.ts`: every app root gets the fonts on the document; a shadow root also adopts the one widget stylesheet and its CSS properties go to the document.
- `color-scheme.ts`: the host page's theme (scheme and skin).
- `morph.ts`: `playMorphBetween(parts, motion)`, the one animation of the panel, the launcher and the edge tab. Each part names its element and the two boxes it moves between, both computed by the launcher's layout, never measured: a part on screen at both ends moves from its old box to its new one, timed by 300ms and `--ease-out`; a part shown at one end only travels from or into its hidden box (a docked panel and its foot into the edge tab, the tab through its edge), timed by 300ms and `--ease-in-out`; a part whose box does not move is left to its own CSS (the floating panel's shutter). `motion: 'spring'` times it with a critically damped spring sampled into a CSS `linear()` curve (a drawer let go before the breakaway). It animates the `translate` and `scale` properties only, so a part's own `transform` and transitions keep working. `shell/launcher/place-runner.ts` calls it from its one effect over the layout's boxes.
- `host-focus.ts`, `hotkey.ts`, `leave-screen.ts`, `widget-layer.ts`: focus lookup on the host page (`hostFocusTarget(widgetContainer)` takes any node the widget renders in, a shadow root as readily as an element, and answers null while the focus it walks down to sits inside it), hotkey parsing (`@tanstack/hotkeys`), Escape off a screen with no exit of its own (picture-in-picture, login: the session's panel, or the latest session's), the widget's z-index.
- `link.tsx`: `Link`, TanStack Router's `createLink` over the kit `Anchor`, the one element for every control a user clicks to go somewhere; a `Link` takes a kit button's look from the kit's `buttonClass`.
- `view-link.ts`: `viewLinkOptions(sessionId, view)`, the link to a session view (`/panel/$sessionId` for `chat`, else `/panel/$sessionId/$view`, both pushing a history entry), and `useSettingsExitLink()`, the link out of settings while the settings route matches (`viewLinkOptions` of its `sessionId` and its `from`, or `chat`), and `latestSettingsExitLink(router)`, the same link read from the settings match of the router's latest location (`router.matchRoutes(router.latestLocation)`), so it answers while settings are still opening.
- `badge.tsx`: `Badge`, the small caps label the composer pill rows and the plugins list show. An `inline-flex` frame with `pad-optical-1.5` and its own `text-xs` line height, and the label in a `text-cap-box` span, so the capitals sit in the middle and its size never follows the parent's line height. Kept out of `settings/settings-ui.tsx` so the chat pane does not load the settings form stack.
- `agent-icon.tsx`: `AgentIcon({harnessId})`, an agent's logo: `Clawd` (`clawd/`, see [clawd/README.md](./clawd/README.md)) for `claude`, the lucide `Plug` otherwise; the composer's connected agents row and the acting notice show it.
- `tone.ts`: `TONE`, the text colour of each `ComposerPillTone`, for the composer pills and the title bar items.
- `easing.ts`: GSAP's eases the title bar items use, as CSS: `POWER2_OUT`, `POWER3_OUT`, `POWER3_IN_OUT` (`cubic-bezier`), and `backOut(overshoot)`, GSAP's `back.out` sampled into a CSS `linear()` of 40 stops.
- `modified-click.ts`: `opensElsewhere(event)`, a click the browser opens somewhere else (a modifier key or a button other than the primary).
- `session-search-schemas.ts`, `quick-search-schemas.ts`: the root route's search params (`open`, `sessionSearch`, `allProjects`) and the quick terminal's (`panes`, `focus`, `from`).
- `shell-screen.ts`: `ShellScreen` and `shellScreen(screen)`, the `{shell: {screen}}` a route's `beforeLoad` returns to name the screen it is. `router.tsx` declares `shell` optional on the router context, so every match carries the field and the chrome reads the innermost match that names one, instead of asking the router which paths match.
- `routed-sessions.ts`: `useRoutedSessions()`, the one reader of the session the route names, and it reads what the router decided, never the raw address: the `sessionId` param (the panel, a view, or the pop-out) with its `$view`, else, only while `/quick` is matched (`useMatch`), that route's own `panes` (the list its `beforeLoad` kept, with the sessions the widget knows are deleted left out) and its validated `focus`, clamped into that list, so the pane it names is the pane the terminal shows. `shown` is every session on screen, `routed` the one the widget acts on, `undefined` when the route names none, which a `panes` search left on another route no longer overrides.
- `quick-search.ts`: the search for a pane layout, and `quickExitOptions(from)`, the link out of the quick terminal (`{href: from}`, or `/` with the panel closed), and `latestQuickExitOptions(router)`, the same link with the `from` of the `/quick` match of the router's latest location, so closing a quick terminal that is still opening returns to where it was opened.
- Media queries use `createMediaQuery` and `createPrefersDark` from `@solid-primitives/media`, for what the
  browser answers about itself (pointer, prefers-dark, print). A question about how big the widget is goes to
  `usePageHost()` (`app/page-host-provider.tsx`), which measures the widget's own host element, not the window;
  its thresholds are `isPhoneBox` and `isSheetBox` in `@internal/frontend-app-api/lib/media-query`, the same
  numbers `PHONE_MEDIA_QUERY` and `SHEET_MEDIA_QUERY` are built from.

## Invariants

- `widget-styles.ts:widgetSheet`: es-toolkit `once`, so the page's `document` gets one sheet, made on first call; every widget root in it (widget, plugin overlays) adopts the same object; the picture-in-picture window makes and holds its own (`shell/pip.ts`) and no root carries the CSS text in a `<style>`; `@property` and `@font-face` stay in `document.head` (`registerWind4Properties`, `registerFonts`)
- `quick-search-schemas.ts:quickSearchSchema`: `panes` is a JSON array of `SessionId`s (the router's default search serializer); a malformed `panes` or `focus` falls back to `[]`/`0`
- `quick-search-schemas.ts:quickSearchSchema`: `from` is kept only as a same-origin path (`/` not followed by `/` or `\`), so a crafted URL can never send closing to another origin
- `../app/panel-chrome.ts:setShutter`: closed is represented by an absent `open` param, never `open=false`
- `morph.ts:playMorphBetween`: does nothing under reduced motion; its animations carry no fill, so a part rests on its own styles when they end, and a new travel cancels the part's running one (a part with no travel keeps it)

## Side Effects

- `morph.ts:playMorphBetween`: Web Animations on each part (`translate`, `scale`, `visibility` while it travels from or into its hidden box) and a counter-`scale` on its children, plus a `translate` that keeps each child at its spot inside the box (moved inside the box where it does not fit, centred where it is larger), so a child that keeps its size while its box changes shape (the mascot in the 500px foot bar) stays at the bar's start instead of the box's middle. A part's size changes geometrically and its position linearly, and the part and its children share one list of evenly spaced keyframes, enough of them (`stepCount`) that the linear blend between two keyframes moves a child's size and place by under a pixel
- `shadow.ts:registerFonts`, `registerWind4Properties`: add `style[data-conciv-fonts]` and `style[data-conciv-properties]` to a document's head when missing (`app/page-host-provider.tsx` for the page, `shell/pip.ts` for the picture-in-picture window)
- `color-scheme.ts:createHostTheme`: `MutationObserver` on `document.body` and `documentElement` class changes
- `../app/panel-chrome.ts:setShutter`: router navigation that replaces the history entry

## Verification

- Run: `pnpm exec turbo run typecheck test --filter=@internal/frontend-defaults` and `pnpm lint` from the repo root (turbo builds the package and its dependencies first)
