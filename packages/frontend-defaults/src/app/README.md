# frontend-defaults/src/app

## Overview

Solid contexts and hooks for app-wide and per-pane state: app context accessors, pane context and provider, panel chrome and composer focus, engine reachability, live-sessions registry, per-session chat and a warm-session query.

## Interface

- `context.ts`: the app context and its accessor hooks.
- `simple-context.tsx:createSimpleContext({name, init, gate})`: a context with its provider and `use` hook; the provider runs `init(props)` once and, gated, renders its children only while the value's `ready` is true; `use` throws `use<name> called outside <name>` outside it.
- `live-sessions.ts`: owns one chat client per session (`useChatSession` keyed on session id and connection generation) and the activity each session shows; a pane is handed the client of its session, never builds one.
- `pane-context.ts`, `pane-provider.tsx`, `pane-status.ts`: the per-session pane context (chat, refresh, attachments, `newSession`, `replaceSession`, `chatEntrance`, and the session `status` that `createPaneStatus` derives from the chat and the row's `lastRunAt`).
- `pane-session.ts:createPaneSession`: the panel session route's pane context and status bar data: the chat, the `sessions.get` query, the refresh coordinator, the session `status`, the run clock's elapsed label, the session's diff totals, attachments, `newSession`, `replaceSession` and `chatEntrance`.
- `start-session.ts`: the one new-session action every caller uses; on a failure it logs, shows the danger notice `Could not start a new session. Check that the engine is running, then try again.` and rejects, so each caller only handles success.
- `browser-engine.ts`: `createBrowserEngine`, the engine connection a host hands the shell as `Platform.engine`.
- `engine-login.tsx`, `reachability.ts`: login, trust and engine reachability; the boot login query (`engineLoginQueryOptions`, started by the router; it exchanges the magic-link code once: `Platform.loginCode` when the host passed one, else the code `ConcivApp` consumes from the URL as the bound app renders, before its router reads the URL (`consumeMagicLinkCode` of `@conciv/client/magic-link`); a failed exchange is not retried on reload), the route guard `ensureLoggedIn`, `loggedIn` for the login routes, and `EngineLoginDialog`, whose `close` is the link its Close button follows (a `lib/link.tsx` `Link`) and that Escape or an outside click navigates to. The dialog's two engine calls are `useMutation`s through its `EngineTrust`: `ask` (`requestAuthCode`, run with `false` when it opens, so a live code is not printed again, and with `true` from "Send a new code") and `exchange` (`requestTrustWithCode`, from the pin). While `exchange` is pending the pin and "Send a new code" are disabled and the status line reads "Authorizing…"; a refusal or a failure clears the pin, and zag's clear itself moves focus to its first box; a reissue that succeeds focuses that box through `PinInputControls.focus` (the controls from `onReady`). "Send a new code" has no pending state of its own. Both run with `networkMode: 'always'`, so while the engine is unreachable they still run and fail after the connection's `authTimeoutMs` (the dialog then says the login failed, or that no code was sent) instead of pausing in TanStack's onlineManager with nothing shown. Each logs its failure with evlog, and a refusal is logged at info without the code. The notice is derived from the two mutations, the later by `submittedAt` winning: `exchange` gives `failed` or the refusal (`mismatch`, `expired`), `ask` gives `requestFailed` or, for a reissue, `newCode`; before either says anything (only the opening `ask` has run), the `linkRefused` notice `/login` passes shows. A digit typed while a notice shows resets both mutations, which clears the notice and the pin's invalid state. An `expired` refusal needs no click: the engine has already printed a new code (`makeAuthRouter`). A spent sign-in link opens the dialog with no code live, so its opening `ask` prints a fresh one.
- `panel-chrome.ts`, `panel-focus.ts`: the panel close handle and frame ref, and the active composer input.
- `warm-session.ts`: resolves the most recently updated session.

## Invariants

- `context.ts:useAppScope`: throws `<hook> called outside the app provider` when `AppContext` is missing
- `pane-context.ts:usePane`, `panel-chrome.ts:usePanelChrome`, `reachability.ts:useEngineReachability`: throw when used outside their provider
- `panel-focus.ts:makePanelComposerFocus.release`: clears the handle only if it is still the current one
- `live-sessions.ts:activityIn`: a null id or no live chat gives `unmounted`; `running` if that session's chat has a run in progress
- `live-sessions.ts:makeLiveSessions`: the active session's chat (`deps.active`) is always alive, so an approval asked while the panel is closed still reaches the launcher; any other session's chat stays alive while a pane has it open, while its last run lifecycle (from hydration or the stream) is not terminal, or while its chat still has client-side work (`clientWorking`: status `submitted` or `streaming`, or status `ready` with a queued follow-up about to drain), so a session left mid-turn or right after Send keeps its client until its work settles; a queued message that is removed never holds it
- `live-sessions.ts:clientWorking`: only `status` is tracked and the queue is read untracked; status is already `ready` when the chat splices a queued follow-up off the queue and stays `ready` until that follow-up is delivered, so the instant with an empty queue and an idle status never re-runs the keep rule
- `live-sessions.ts:hydrated`: a terminal `lastRun` settles the run only when it is the run this registry is watching, so a run that ended while the connection was down still settles once a replacement client hydrates, and older terminal runs are ignored
- `warm-session.ts:createWarmSession`: the warm id latches once set; queries run only while `connected()`, and `sessionId` answers only while `connected()`
- `pane-provider.tsx:PaneProvider`: `newSession` calls `props.onNewSession` if given, otherwise creates a session over rpc and navigates to it
- `pane-session.ts:createPaneSession`: `chatEntrance` is `anim-tab-left` while the chat is shown after another view (settings excluded), so the chat slides in from the left when the user comes back to it, and empty otherwise; `PaneProvider`'s is always empty
- `pane-session.ts:createPaneSession`: `newSession` starts a session through `useStartSession`, navigates to it and announces `Started a new session`; a failed start is already logged and notified, so it is swallowed
- `pane-provider.tsx:PaneProvider`: `replaceSession(sessionId)` calls `props.onReplaceSession` if given (the quick terminal swaps that pane's id in place), otherwise navigates to `/panel/$sessionId`; `replaceSession` is required on every pane context, and the panel route's own pane context navigates to `/panel/$sessionId` with it

## Side Effects

- `pane-provider.tsx:openNewSession`: `rpc.sessions.create` through `useStartSession`, invalidates the sessions cache, navigates to `/panel/$sessionId`
- `start-session.ts:useStartFailed`: logs a failed create and shows a danger notice; `useStartSession` and the quick terminal's `sessions.create` mutation (`onError`) use it
- `warm-session.ts:createWarmSession`: queries the first `sessions.list` page with `limit: 1` (the newest session) and `sessions.resolve` with the same options `newestSessionId` uses (`newestListQuery`, `newestResolveQuery`: `networkMode: 'always'`, `retry: false`), so a warm read in flight when the engine drops fails instead of pausing, and `newestSessionId` never joins a paused fetch; the warm queries refetch on their own once `connected()` is true again
- `warm-session.ts:newestSessionId`: `fetchQuery` with `staleTime: 0` on the same `sessions.list` query, so each call asks the engine (a session started outside this widget is not in the cached list), then `ensureQueryData` on `sessions.resolve`, both with `networkMode: 'always'` and `retry: false`, so a read while the engine is unreachable is not paused by the `onlineManager` (`@conciv/client` `setupEngineReachability`): the rpc client retries it until its call deadline, then it fails; for `/panel/`, the quick terminal's first pane and the connect flow
- `live-sessions.ts:makeLiveSessions`: opens chat sessions through `useChatSession` (`@conciv/client`) against `apiBase`; a terminal run lifecycle (streamed, or hydrated for the watched run) invalidates `sessions.list`, `sessions.search` and, for that session only, `sessions.get` and `markers.list` (`invalidateSession` in `data/app-data.ts`) and, for `completed`, announces the reply, whichever tab or session is showing

## Verification

- Run: `pnpm exec turbo run typecheck test --filter=@internal/frontend-defaults` and `pnpm lint` from the repo root (turbo builds the package and its dependencies first)
