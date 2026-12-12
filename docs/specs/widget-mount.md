# Widget mount: one synchronous render, commands as events on the mount element

Status: draft 2026-12-12, decisions by Omri in conversation the same day. Withdraws `widget-providers.md` and its PR
#1513 (closed): its slices swapped Effect primitives for Promise ones file by file and kept every layer that starts a
resource. This spec is the first small piece of the redo, written the opencode way.

## Problem Statement

A host page that mounts the widget goes through four layers that each create resources and each release them their
own way: the public handle (`createConciv`), the mount implementation that builds the engine connection, the browser
tab claim, the shadow root with its page listeners and the memory history, then the app shell that creates more again
and the root route that creates the rest. Things made outside the Solid tree are packed into a `Platform` bag and passed
in; the tree hands its own API back out through a deferred value so the handle can call into it.

Because `mount(el)` returns a Promise (it waits on a dynamic import) and `rpc` calls can arrive before, during or after
mount, the handle carries a state machine of pending values, races against unmount and queues calls until the tree is
ready. Every host that mounts the widget inherits that: it awaits `mount`, catches its rejection and awaits each
command. None of this exists in opencode, whose whole entry is `render(() => <App/>, root)` and whose host (the
Electron desktop app) drives the app from a component inside the tree.

## Solution

`createConciv(el, init)` renders the widget into `el` synchronously and returns `{unmount}`. Everything the widget
needs is created inside the render tree by the component that owns it and released by that owner.

Hosts talk to a widget through typed DOM events on the element they mounted it on, in both directions. A host page opens
or closes the panel, or points the widget at another engine, by dispatching an event on that element. The widget
announces its connection, its panel state and a dock reveal by dispatching events on the same element. Two widgets on
one page never hear each other.

## End State (Omri, 12-12)

Every piece moves toward one shape, and no piece may step away from it:

- **One call.** A host calls `createConciv(el, init)` with the element and plain options. That call is the only thing
  outside the tree. It creates the host element and the render root and nothing else.
- **One tree does everything.** Every resource the widget has (engine connection, tab claim, history, router, query
  client, login, widget log, plugin host, sessions, page guards, panel commands, host events) is created by one provider
  or component inside that render tree and released by its `onCleanup`, the way opencode's `app.tsx` composes its
  providers.
- **One composition layer (Omri, 12-12).** Exactly one component lists every provider in order, as opencode's
  `app.tsx` does: `ConcivApp`. Everything the widget owns is added there and nowhere else. No piece adds a wrapper or a
  layer; each piece removes one into it (`mount-impl.tsx` now, `BoundApp`/`ServersApp` in piece 2, `RootChrome` in piece
  3). `mountWidget(el, options)` in `frontend-defaults` creates the host element and renders `ConcivApp`, composing
  nothing; `createConciv(el, init)` in `@conciv/app` reads the browser defaults and calls it; tests call it with a fake
  engine.
- **One cleanup.** `unmount()` disposes the render root and removes the host element. Nothing else releases anything.
- **Events reach owners that exist at render.** The host-event owner and the panel commands sit high in the tree and
  render at once, so a command sent right after `mount` is heard.

Pieces, in order, each a branch that compiles and passes its gates:

1. **This spec:** the `mount.ts` promise machine and `mount-impl.tsx` go; the tab claim is inside the tree; events on
   the mount element replace `rpc`.
2. **Engine and `Platform`:** an engine provider owning `apiBase` (rebind as a keyed `Show`); `ConcivApp`, `BoundApp`
   and `ServersApp` become providers; the `Platform` bag goes.
3. **Root:** `__root.tsx`'s `RootChrome` splits into owners: panel commands and host events high in the tree (rendered at
   once), launcher and panel drawing below; the outgoing events move to the host-event owner.
4. **Inside:** history persistence, browser-tab opener, plugin host, UI agent and plugin browser parts lose Effect and
   become owners.

## User Stories

1. As a host page author, I want `createConciv(el, init)` to return as soon as the widget is rendered, so that I don't await or catch
   a Promise to put the widget on my page.
2. As a host page author, I want `unmount()` to release everything the widget made, so that unmounting leaves no socket,
   listener, lock or element behind.
3. As a host page author, I want to open the panel by dispatching `conciv:panel` with `open` on my mount element, so that
   I can open the widget from my own UI.
4. As a host page author, I want to close and toggle the panel the same way, so that one event covers every panel
   command.
5. (Piece 3, Omri 12-12: until then an event sent before the widget is ready is not heard.) As a host page author, I want a panel event dispatched right after `createConciv(el, init)` to take effect, so that I never wait
   for the widget to be ready before sending a command.
6. As a host page author, I want to point the widget at another engine by dispatching `conciv:engine` with its `apiBase`,
   so that the widget follows an engine that moved.
7. As a host page author, I want to listen for `conciv:connection-changed` on my mount element, so that my page can show
   whether the widget reaches its engine.
8. As a host page author, I want to listen for `conciv:panel-toggled` on my mount element, so that my page can react when
   the panel opens or closes.
9. As a host page author with two widgets on one page, I want each widget to hear only the events on its own element, so
   that a command meant for one never reaches the other.
10. As a host page author with two widgets on one page, I want each widget's announcements on its own element, so that I
    know which widget changed.
11. As a host page author, I want the event names and detail types exported from one typed map, so that my listeners and
    dispatches type-check.
12. As a React, Preact or Solid wrapper user, I want the wrapper to mount the widget synchronously in its effect and
    unmount it in its cleanup, so that the component's lifetime is the widget's lifetime.
13. As a page using the script tag, I want the script to mount one widget synchronously, so that a second script call
    keeps the first widget.
14. As a dock user, I want the docked widget's reveal request to arrive on the dock's mount element and stay cancelable,
    so that the dock host can still refuse a reveal.
15. As the conciv site, I want the `?try=` link to open and close the live widget by dispatching `conciv:panel` on the
    live widget's element, so that the site drives its widget without a handle.
16. As the conciv site's "try it live" button, I want to read the connection from the live widget's element, so that the
    button no longer listens on `window`.
17. As the iOS app, I want the native entry to turn the app's messages into `conciv:panel` and `conciv:engine` events on
    its element, so that the app can open, close and rebind the widget.
18. As the iOS app, I want to hear `conciv:panel-toggled` from the element the native entry mounted, so that the app sees
    panel changes of its own widget only.
19. As a widget user, I want the panel and chat to load while the launcher is already on screen, so that the page is not
    held up by the widget's heavy code.
20. (Piece 3.) As a widget user, I want a panel open sent before the panel's code has loaded to show the panel once it loads, so that
    no command is lost.
21. As a widget user, I want a rebind to tear down the old connection's session and start on the new engine, so that I
    never see the old engine's data under the new one.
22. As a widget user typing in the widget, I want my keystrokes to stay out of the host page's shortcuts, so that typing
    in the composer never triggers the page.
23. As a widget user selecting text in the widget, I want the selection to stay inside the widget, so that a drag never
    selects the host page.
24. As a widget user reloading the page, I want the widget with an id to keep its tab and its last screen, so that a
    reload returns me where I was.
25. As a widget user with two browser tabs, I want each tab's widget to claim its own browser tab identity, so that the
    two tabs never share one.
26. As a widget user on a host that uses TanStack Router itself, I want mounting the widget to leave the host's router
    global untouched, so that the host's router devtools keep working.
27. As a conciv contributor, I want every resource the mount used to create outside the tree to be created by one owner
    inside it, so that one dispose releases everything in reverse order.
28. As a conciv contributor, I want no Promise state, race or queue in the mount path, so that the mount code reads top to
    bottom.
29. As a conciv contributor, I want the host-command component to be the only place that listens to incoming events, so
    that there is one place to read what a host can ask.

## Implementation Decisions

- **One call mounts (Omri, 12-12).** `createConciv(el, init)` mounts at once and returns `{unmount(): void}`; there is no
  separate `mount` step and no "already mounted" state: a remount is a new call. It validates the widget
  id, creates the host element and its shadow root, and calls Solid `render` once. `unmount` disposes that render root and
  removes the host element, nothing else. `mountConciv` (script tag) becomes synchronous too.
- **No `rpc`.** The handle's `rpc`, the `Panel` and `Engine` definitions it hands out, the `WidgetApi` deferred the tree
  resolves and the call queue all go. `NOT_MOUNTED`, `UNMOUNTED` and `NO_ENGINE_TO_REBIND` stop being handle errors.
- **No code split at mount (Omri, 12-12).** The dynamic import that made `mount` async goes: the package entry imports
  the widget statically. Screens stay lazy route files as on main. Measured on the main build: what the dynamic import
  loaded is 4.4 MB raw, 1.4 MB gzip; the script tag, the bundler starter and the native entry mount at once and download
  the same total, while a page importing `@conciv/app` through a wrapper now loads it with its own imports.
- **Creators move into the tree.** What the mount implementation created before `render` (the engine connection, the
  browser tab claim, the shadow-root page guards that keep editable keys off the host page and selection inside the
  widget, the servers-mode memory history, the host router global's save and restore) is each created by one component
  inside the render tree and released with `onCleanup` in the same function. The mount implementation file goes.
- **Browser tab claim, inside the tree.** A tab provider starts the claim at render for a named widget and owns an
  `AbortController` it aborts in `onCleanup`. The claim keeps #1406's behaviour unchanged: the tab id from
  `sessionStorage`, the Web Lock taken with `ifAvailable`, a refused id derived to `<id>.<segment>` and claimed once
  more, `persist: false` when the id may be shared or lost. The lock is held until the provider's signal aborts, so the
  owner that claimed it releases it, and a remount gets the same id back. The provider hands the claim's Promise down; no
  entry, wrapper or `mount` knows about tabs. Shape (from the design discussion):

  ```ts
  function holdTabLock(tab: BrowserTabId, signal: AbortSignal): Promise<boolean> {
    return new Promise((granted) => {
      void navigator.locks.request(`conciv-tab:${tab}`, {ifAvailable: true}, (lock) => {
        granted(lock !== null)
        if (lock === null || signal.aborted) return
        return new Promise<void>((release) => signal.addEventListener('abort', () => release(), {once: true}))
      })
    })
  }
  ```

- **History keeps the engine's SQLite adapter.** The router and its history are created at render. The history
  persistence starts once the tab claim answers, and the router's first load already waits for the persistence to settle
  (its first `history.read`), so the claim adds no new wait. A navigation before the read settles (a host's `conciv:panel`, a
  user click) counts as the user's move and the restore is skipped, #1406's existing rule. An unnamed widget, or a claim
  with `persist: false`, uses the memory history.
- **One typed event map.** `@conciv/types/event-bus` exports the event names and detail types of both directions:
  - incoming: `conciv:panel` with detail `'open' | 'close' | 'toggle'`; `conciv:engine` with detail `{apiBase: string}`.
  - outgoing (unchanged names and details): `conciv:connection-changed`, `conciv:panel-toggled`, `conciv:dock-reveal`
    (cancelable).
- **Every event goes on the mount element.** The widget dispatches outgoing events on the element passed to `mount`, and
  listens for incoming ones there. Nothing in the widget dispatches on or listens to `window` for these events.
- **One host-command component.** A component inside the tree binds the incoming events with `makeEventListener` on the
  mount element: `conciv:panel` runs the panel's open, close or toggle, `conciv:engine` runs main's existing rebind. Its
  owner releases the listeners. No class, no queue, no retry. In this piece the listeners sit beside the panel code in the root route, so an event sent before the widget is on screen is not heard (Omri, 12-12); piece 3 moves them high in the tree.
- **Callers.**
  - React, Preact and Solid wrappers call `mount` and `unmount` synchronously; their `.catch(reportError)` goes.
  - The unplugin dock module listens for `conciv:dock-reveal` on the element it mounts.
  - The site's live widget dispatches `conciv:panel` for `?try=` and listens for `conciv:panel-toggled` and
    `conciv:connection-changed` on its element; the "try it live" button reads the connection from the site's query cache,
    which the live widget writes.
  - The native entry mounts on its element, turns the iOS bridge's `open`, `close` and `rebind` signals into incoming
    events on it, and hears `conciv:panel-toggled` there. `builtins` no longer receives the handle, and the plugin API
    gains nothing.

## Testing Decisions

- **One seam: the mount element.** Tests act as a host page: `createConciv(el, init)`, dispatch events on `el`,
  listen to events on `el`, and read the widget through roles and text. Nothing reaches inside the tree.
- **No tests are added (Omri, 12-12).** Existing tests keep their steps and assertions and change only how they drive
  the widget: handle calls and the deferred become events on the element, awaited Promises become waiting for what the
  user sees. Done means every existing test passes. Behaviour no existing test covers is checked by hand in the running
  app, in Chrome and Firefox.
- **Where:** the `@conciv/app` mount e2e suite, the shell e2e suites and the tab-claim unit test (ported off Effect).
- **Good test:** it does what a host page and a user do, against the real engine or the fake engine binding the suite
  already uses, with no mocks and no sleeps.
- **Prior art:** the same suite's "the host page drives the widget through its handle" and "the host page hands the widget
  an engine" journeys.

## Out of Scope

- Piece 2 (Omri, 12-12): an engine provider that owns `apiBase` with the connection under a keyed `Show` (rebind as a
  change of `apiBase`), and removing the rest of the `Platform` bag. This piece removes only its `widget` deferred,
  `browserTab` and the `persist` flag.
- The app shell's router, query client, login and widget log, and everything the root route creates.
- Sessions, the plugin host and plugin browser parts, and removing Effect from them.
- The site playground and the standalone dev page, which render the app themselves, beyond dropping the deferred.
- The test helpers beyond what the removed `Platform` fields force.
- Shrinking what loads before the panel opens (1.4 MB gzip on main): its own issue.
- The engine side.

## Further Notes

- Opencode reference: the web entry renders once into its root; the desktop host binds its menu inside the tree with
  `onCleanup(bindDesktopMenu((id) => command.trigger(id)))`; screens are `lazy()` route components.
- TanStack's devtools event client was read and not adopted: its emit-before-ready queue and connect retry loop are the
  waiting this spec removes, and its single global target lets two widgets hear each other.
- The window command bus removed by #1346 put incoming commands on `window`; putting every event on the mount element is
  what makes two widgets on a page safe.
