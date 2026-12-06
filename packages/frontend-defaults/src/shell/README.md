# frontend-defaults/src/shell

## Overview

App shell pieces: launcher FAB, notices and toasts, engine stale and unreachable notices, picture-in-picture window, layer stack, effects portal, error and pending screens.

## Interface

- `fab.tsx`: the launcher button controlling `#conciv-chat-panel`; the robot's binary digits avoid the open panel's frame.
- `session-header.tsx`: `SessionHeader`, the session header the session layout draws on every session screen (Chat, the plugin views and settings), a browser toolbar: close (a plain dot on the dock, which has no close control) and pop out as traffic lights, the session menu (`useSessionMenu`, its button described by the session title), New session, Back (`useCanGoBack`), Reload that turns into Stop while a run is in progress, and the Settings link (`useSettingsExitLink` leaves settings); Pop out and the menu's Pop out row are links from `pop-out.ts` `usePopOut`; it raises the pop-out-lost notice, keyed on the session whose pop-out was refused.
- `address-item.ts`: `AddressItem` (value, label, group, optional hint and keywords, `action`) and `AddressSource`, a function returning items. Anything can feed the bar by passing a source; the bar never changes for a new kind of item.
- `places.ts`: `usePlaces`, the bar's own source: the session's views, the Settings route's children that carry a `staticData.settingsTab` (by its `order`) and the plugin settings pages after Plugins, each navigating with `linkOptions` (the views through `lib/view-link.ts` `viewLinkOptions`); `current` is the last place `useMatchRoute` finds open. The hint is the readable path: `chat/` and the session title as a lowercase kebab slug, a view or page as a slug of its label.
- `address-bar.tsx`: `AddressBar`, the kit `Combobox` under the toolbar over the places plus any `sources` it is given, grouped by `group` through the collection's `groupBy` and filtered with Ark `useFilter` on label, hint and keywords. Picking an item (click, Enter or an agent's `setValue`) runs its `action` from `onValueChange`. Idle it reads the project name, then the current place's hint, the last part in full contrast; focused it holds the same text selected. On Chat the pencil (kit `Editable`) turns the last part into a field holding the real title, selected, and Enter, the check or leaving the field renames through `rpc.sessions.rename` (an empty or unchanged name is not sent); Escape cancels. The pencil and the check are one button whose icons cross-fade through the kit `Swap`; clicks on it do not count as leaving the field. Enter on text that matches nothing keeps the list open with a “Nothing here matches” line. The dot on its left opens the connection: engine, project and root, branch, agent and model; it pulses while a run is in progress.
- `notices.tsx`, `notice-context.tsx`: the one notice store, provided in `routes/__root.tsx`; the panel, quick terminal and picture-in-picture layouts each draw the surface, and a standing notice a layout raises is removed when that layout unmounts.
- `engine-notice.tsx`, `engine-lock-messages.ts`: the standing engine notices (stale, unreachable, locked, outdated) and the locked notice's sentence, also the pane's send refusal and disabled Send label while locked. The outdated notice reads the connection's `version()` (the `x-conciv-version` header of `${apiBase}/health`, `packages/client/src/engine-connection.ts:547`) and asks to update the @conciv packages when it is missing or semver-older than the widget.
- `pip.ts`: the picture-in-picture popup, with a shadow root that adopts a widget sheet made for the popup's own document.
- `pop-out.ts:usePopOut`: the `Pop out to a window` link of the session menu and the quick terminal: a `Link` to `/pip/$sessionId` whose click opens the popup window first (`openPipTarget`, inside the click so the browser allows it) when it is a click the router follows in place (the primary button, no modifier key); a modified click opens no popup and is the browser's; when the browser refuses it the click is cancelled and the session opens inline with `popOut: 'lost'` (`replace`); the pop-out-lost notice's `Pop out again` is the same link.
- `plugin-surfaces.tsx`: where the routes draw the plugin host: route-backed panel tabs and their status bar entries, the `page.overlay` slot (inside an Ark `FocusTrap` while an overlay that hides the widget is open) and the `window.bottom` slot.
- `error-screen.tsx`, `pending.tsx`, `refresh-button.tsx`, `rpc-error-message.ts`: error, empty and pending screens, and the rpc error sentences (`SESSION_NOT_FOUND_MESSAGE` is `This session no longer exists.`).
- The layer stack lives in `@internal/frontend-app-api/lib/layers`.

## Invariants

- `notices.tsx:createNoticeStore`: at most 3 standing toasts (`STANDING_LIMIT`); a toast never expires while `persist` or `loading` is set; otherwise it expires after `duration` when one is given, with or without actions; with no `duration`, a toast with an action stays and one without expires after 6 s (`FUSE_MS`)
- `notices.tsx:createNoticeStore`: a `key` dedupes a notice by toast id
- `notices.tsx:createNoticeStore`: a single action renders inline through Ark's toast `action`; several ride the toast's `meta` and wrap to a row under the text; each runs its action and dismisses the notice; a `linkAction` renders a `Link` (the pop-out-lost notice's `Pop out again`), stays until its key is removed, and is not dismissed by its click
- `notices.tsx:StandingNotice`: its action is a button (`action`, runs a function) or a `Link` (`linkAction`, the locked notice's `Log in` to the login route of the session or its view)
- `notices.tsx:createNoticeStore`: a success notice with no icon shows the lucide `check`; a loading notice shows the kit `Loader` in the icon slot
- `notice-context.tsx:useNotices`: throws outside `NoticeContextProvider`
- `engine-notice.tsx:EngineStaleNotice`: one standing notice per engine `fingerprint`; cleared when the engine reports not stale and when the component unmounts
- `engine-notice.tsx:EngineUnreachableNotice`: shown only while `sustainedOffline()`, and removed when the component unmounts; Retry calls the connection's `reset()` at once, then re-runs the login check and `router.invalidate()`
- `../router.tsx:defaultErrorComponent`: runs its Retry when it mounts on a refused (`UNAUTHORIZED`) error while the engine already trusts this browser, and on a trust flip from untrusted or revoked to trusted while it is shown
- `rpc-error-message.ts:classifyRpcError`: reachability errors map to the transport message, otherwise the error message or the generic one
- `refresh-button.tsx:RefreshButton`: disabled while a run is in progress or a refresh is running
- `panel-edges.tsx`, `panel-placement.ts`: the floating card's size comes only from `PANEL` (`@internal/uno-preset/panel`): it starts at `defaultWidth` and the lesser of `defaultHeight`, `defaultHeightShare` of the viewport and the viewport less `heightInsetRem`, and resizes down to `minWidth` and `minHeight`, as the inline `width` and `height`; the card class carries no size. The launcher's width cap still wins over `minWidth` (the card never leaves the screen); a card that ends up no wider than `narrowWidth` gets the narrow chat spacing from `chat-density`'s container query. A viewport no wider than `phoneWidth`, or too short for `minHeight` plus `heightInsetRem` (`SHEET_MEDIA_QUERY`, frontend-app-api `lib/media-query.ts`), gets the sheet instead of the card; the same query hides the launcher under an open sheet and drops the card's frame from the launcher's digit obstacle (`routes/__root.tsx`). `PHONE_MEDIA_QUERY` stays width only: the mobile plugin views and tabs, the plugins' `phone` flag and the compact session header follow it, so a short desktop window keeps them.
- `routes/pip.$sessionId.lazy.tsx`: the pop-out window's root is a size container (`container-size`), as the panel is, so the chat's narrow spacing, `chat-measure`'s `cqi` and the page plugin's `cqh` heights (`grab-card.tsx` `max-h-40cqh`) read the window there too.

## Side Effects

- `pip.ts:openPipWindow`: `window.open('', 'conciv-pip', 'width=480,height=620,popup')`, writes the popup document, attaches a shadow root and delegates events to it
- `engine-notice.tsx:EngineStaleNotice`: reads `meta.engine` while connected and again on window refocus and on every reconnect of the engine socket (`refetchOnReconnect: 'always'`), never on a timer; reachability itself comes from the socket's open and close
- `engine-notice.tsx:EngineUnreachableNotice`: Retry re-runs the login check and resets the browser rpc connection

## Verification

- Run: `pnpm exec turbo run typecheck test --filter=@internal/frontend-defaults` and `pnpm lint` from the repo root (turbo builds the package and its dependencies first)
