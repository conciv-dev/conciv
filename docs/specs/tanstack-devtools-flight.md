# TanStack's own devtools buttons fly into conciv's tabs (Omri's ruling 2026-12-03)

Branch `feat/tanstack-devtools-flight`, worktree `.claude/worktrees/tanstack-devtools-flight-real`, cut from
`feat/tanstack-devtools-panel` (PR #1338: the Router and Query pane tabs). Rebase on main once #1338 merges. The
spike that proved this is `spike/tanstack-devtools-flight` (`packages/plugins/tanstack/src/devtools-flight.tsx`,
`.scratch/REPORT.md` in its worktree): reuse its flight, toast and store; replace its hacks as below.

## What the user sees

A host app that already renders TanStack's floating devtools (`<TanStackRouterDevtools />`,
`<ReactQueryDevtools />`, or the unified `<TanStackDevtools />` from `@tanstack/react-devtools`) gets, the first time
conciv's widget is open on that project:

1. Their button flies, on a curved path, into conciv's tab: Router's button into the Router tab, Query's into the
   Query tab, the unified button into both (one logo per tab, from the same start). The tab gets a small bump when the
   logo lands.
2. Their button is hidden on the page.
3. One toast per button: "TanStack Router devtools moved into conciv", with the action **Show TanStack's button**,
   which unhides it for good.
4. Once per project: a reload, or a later open, does nothing.
5. `prefers-reduced-motion`: no flight; the button hides and the toast shows.

While the widget is closed nothing happens: their button stays where it is. The flight waits for the widget to be
open, so it always lands on the tab where the devtools now live. Nothing flies to the launcher.

## Core: `ctx.layout.state` and `usePanel().visible()` follow the widget

No new API. The two that exist say a tab is on screen while the widget is closed; they are fixed to say what they
promise.

- `ctx.layout.state(key, session)` (`packages/frontend-defaults/src/runtime/plugin/host-apis.tsx`, `state`) returns
  only `'visible'` or `'closed'` today, from the active view alone. It becomes:
  - `'closed'` while the widget is closed (the shell's `panelOpen`, `routes/__root.tsx`), or the tab is not in the
    session's strip, or the session is not the one the widget shows;
  - `'open'` while the widget is open and shows the session and the tab is in its strip but another tab is active;
  - `'visible'` while the widget is open and the tab is the active one.
    `'active'` stays unreturned (out of scope). Update the doc comment on `Layout.state` in
    `packages/frontend-plugin-api/src/host-apis.ts` to list the three.
- The pane's frame (`packages/frontend-defaults/src/shell/plugin-surfaces.tsx`, `shown: () => true`) follows the
  widget's open state, so `usePanel().visible()` is false while the widget is closed. Check every reader of
  `visible()` and `shown()` in core and plugins still behaves (a reader that pauses work while hidden now pauses
  while the widget is closed: that is the intended meaning).
- Get `panelOpen` to `host-apis.tsx` and the pane the way the shell already passes state down (no module state, no
  new context if an existing one carries it).

## Plugin: `packages/plugins/tanstack/src/devtools-flight.tsx`

From the spike, with its hacks replaced:

- **Landing target.** No `[role="tab"]` text search. The tab label is our own JSX (`devtools-panel.tsx`); it gives
  its element to the flight (a ref into a plugin-owned keyed store, one per devtool). The flight starts for a devtool
  when its button is on the page, it has not flown in this project, and `ctx.layout.state(tabKey, session)` is not
  `'closed'` for the session `ctx.sessions.attached()` names.
- **No launcher lookup.** Removed with the closed-widget flight.
- **Finding their buttons.** By accessible name, as the spike: `button[aria-label="Open TanStack Router Devtools"]`,
  `button[aria-label="Open Tanstack query devtools"]`, `button[aria-label^="Open TanStack Devtools"]` (the unified
  trigger; a docked variant appends " (docked)"). They can mount after the plugin starts, so watch `document.body`
  with one `MutationObserver` (`childList`, `subtree`) that only re-runs the three `querySelector` calls; it
  disconnects when every devtool has flown or is absent by project state. Own it with Solid's owner (`onCleanup`).
  No timers, no polling.
- **Hiding.** One `<style>` in the host `document.head` with `display:none !important` on the hidden buttons'
  selectors, as the spike. Removing it restores them. Their elements are never touched.
- **Store.** `ctx.storage.store('devtools-flight', {schema, initial: {flown: [], hidden: []}, scope: 'project'})`, as
  the spike.
- **Flight.** The spike's Web Animations API arc with `offset-path`, no library. Its rects are read at launch.
- **No replay command.** The spike's `/replay-devtools` goes.

## Known, not ours

- With both separate buttons on a page, TanStack's Query logo draws with Router's SVG defs (both use Solid's
  `createUniqueId()` in separate Solid copies, so ids collide). Hiding Router fixes it; restoring brings it back.
  Not fixed here.
- TanStack's unified trigger defaults to the bottom-right corner, under conciv's launcher. The flight hides it, so
  that is fine once it has flown; before that, and after a restore, it sits under the launcher. Not fixed here.

## Tests

In `packages/plugins/tanstack/test/e2e` (browser mode), against a page that renders TanStack's floating devtools
(React host inside the test, as the plugin's existing e2e does). One `describe` per flow:

- Widget closed: their button stays visible, no toast. Open the widget: the button is hidden, the toast "TanStack
  Router devtools moved into conciv" shows; its action brings the button back; reopening does not fly again.
- Unified trigger: one toast naming both tabs; the action brings it back.
- A button that mounts after the widget is open still flies.
- Reduced motion (emulated): no flight element, button hidden, toast shown.

The core change gets its test in `frontend-defaults`: `ctx.layout.state` is `'closed'` while the widget is closed,
`'open'` for a listed tab that is not active, `'visible'` for the active one. Raise no test budget without the
account AGENTS.md asks for.

Changeset: `@conciv/plugin-tanstack` and `@conciv/app` (frontend-defaults ships in the widget), patch.

## Revisions (2026-12-03, during the build)

- The flight is a pure machine (`devtools-flight-machine.ts`, `transitionFlight(state, event) -> {state, effects}`)
  plus an Effect driver (`devtools-flight.tsx`), as `.github/skills/code-review/SKILL.md` asks.
- The `MutationObserver` stays connected for the plugin's life (three `querySelector` calls per mutation batch); it
  does not disconnect once everything has flown.
- Reduced motion is pinned in the machine's unit table, not in an e2e journey: the browser test project always runs
  with reduced motion, and switching it per test would be a new test-utils option. For the same reason no automated
  test runs the animated path; it was checked frame by frame in Firefox and Chromium by hand. A motion-on journey is
  a follow-up that needs the maintainer's yes.
- Their button hides as its logo leaves: the logo takes the button's place at once, waits for the widget's own
  animations that move the tab (bounded), then flies and lands on the settled tab title.
- Hiding the Query button also hides TanStack's `.tsqd-open-btn-container` wrapper, which otherwise leaves a dot.
- The unified button is ready when any of its tabs is listed, and flies only to listed tabs (a Query-only host gets a
  Query-only flight).
- A hidden button shows for 0.2 to 0.5 s on reload, before conciv's code has loaded. The plugin cannot hide it
  earlier; that would need a host-side style.
- The fake engine lists the real engine's builtins, so the page plugin starts in tests without a workaround.
