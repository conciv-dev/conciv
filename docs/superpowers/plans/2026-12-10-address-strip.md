# One-row Safari title bar that folds to the page name (CONCIV-128) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> In this repo plan work runs on herdr lanes; lanes run no tests, the orchestrator runs every test.

**Goal:** Replace the two-row session header with a one-row Safari title bar that lies over the chat thread and folds
to a 30px page-name line while the reader scrolls down.

**Architecture:** A new compound `TitleBar` in frontend-defaults owns the layout (CSS grid, fluid sizes from new
uno-preset shortcuts) and a zag fold machine. The chat thread exposes the reader's scroll through its viewport
context, handed up through the pane context. The existing app-bound pieces (address field, session menu, traffic
lights, settings, panel position) are passed into the title bar as children; their internals are not rewritten now
(Omri, 2026-12-10).

**Tech Stack:** Solid, zag (`@zag-js/core`; `useMachine` from `@conciv/ui-kit-system/agent`), Ark parts from
ui-kit-system, TanStack Virtual (ui-kit-chat thread), UnoCSS (`@internal/uno-preset`), Storybook play functions run
by the Storybook Vitest project (`apps/storybook`).

**Spec:** `docs/specs/address-strip.md` (02302647fc). Decision numbers below are the spec's. Prototype inventory and
archived diff, for behaviour reference only (none of its code is copied): `~/.claude/handoffs/fir-128/poc-inventory.md`.

## Global Constraints

- Branch `feat/address-strip`, rebased on `origin/main` first (it must contain #1503's tokens). Commit locally, do NOT
  push, do NOT open a PR.
- Implementers run no tests; Fable runs every gate. Implementers may run typecheck, lint and build.
- AGENTS.md rules: functions not classes, no IIFEs, no comments, no `any`/`as`/`@ts-ignore`, ≤2 params else one
  options object, no raw `createSignal`/`createEffect` in new code, no module-level state, the creator releases its
  own resources (`onCleanup` where created).
- Styling: preset classes and the CONCIV-122 closed token set only; no bracket classes in source (blocklist), no margins
  except `m*-auto`, no new `.css`. Fluid values live in the preset (Task 2).
- Logic in machines (decision 29): the fold is a zag machine; its timers are machine effects; components send events
  and read the machine's `api` only.
- Compound parts as children (decision 30): a Root takes machine props; parts take only Ark-style `asChild` and
  element attributes; no element slots as props; no DOM queries for another part.
- Layout by CSS (decision 31): no width reads to size or place the row.
- Motion uses existing tokens (decision 15): `--chat-duration-slow` (300ms) with `--chat-ease-expo`; hover intent =
  `--chat-show-delay` (300ms); fold-back pause 160ms; settle grace 100ms; instant under reduced motion.
- Copy, verbatim: "Rename session", "Settings", "Panel position", "Couldn’t load this session" (existing `ROW_FAILED`),
  "Back", "New session", "Session options", "Reload", "Stop".
- ui-kit-system does not change; ui-kit-chat changes only to expose the reader's scroll (decision 32).
- Changeset: `@conciv/app` and `@conciv/ui-kit-chat`, patch.

- Commit order (found in Task 3): the fallow gate blocks any commit while the worktree holds a file or export no product code imports, and stories do not count (`.fallowrc.json` ignores `*.stories.tsx`). Tasks 3-6 add parts only Task 7 wires, so they stay uncommitted in the worktree: Fable reviews and tests each task there and backs its files up to `~/.claude/handoffs/fir-128/wip-t<N>/`; once Task 7 wires them, each task is committed by pathspec in order. No fallow config change, no hook bypass.

## Review Focus

1. A virtualizer size correction above the viewport while the reader scrolls must not count as travel. Test: Task 4.
2. Older pages prepending at the top must not fold or open the bar. Test: Task 4.
3. A card or menu opened from the bar (its content portals outside the header) holds the bar open while the thread
   scrolls behind it. Test: Task 5.
4. A press that becomes a panel drag leaves the fold unchanged; a click in place opens and pins. Test: Task 5.
5. Width sweep 340–560px: no jump (status slot, centred name, sides), the bar stays centred. Test: Task 3.

---

## File Structure

- `packages/uno-preset/src/titlebar.ts` (create): the title bar's fluid shortcuts.
- `packages/frontend-defaults/src/shell/title-bar/` (create):
  - `fold.types.ts`, `fold.machine.ts`, `fold.connect.ts`, `fold.dom.ts`, `fold.anatomy.ts`, `fold.ts`: the zag fold
    machine, laid out like `shell/launcher/place/`.
  - `title-bar.tsx`: compound `TitleBar = {Root, Bar, Start, Center, End, Content, Keep, Fade}`, `useTitleBar()`.
  - `site-card.tsx`: compound `SiteCard = {Row, StatusRows}` for the connection dot's card.
  - `title-bar.stories.tsx`: stories with play functions.
- Modify: `shell/session-header.tsx`, `shell/address-bar.tsx`, `shell/core-titlebar-items.ts`, `shell/panel/dock.ts`,
  `shell/panel/position-menu.tsx`, `routes/panel._authed.$sessionId.lazy.tsx`, `app/pane-context.ts`,
  `app/pane-session.ts`, `app/pane-provider.tsx`, `pane/chat-pane.tsx` (all under `packages/frontend-defaults/src`).
- Modify: `packages/ui-kit-chat/src/behaviors/create-thread-virtualizer.ts`, `primitives/thread/viewport-context.tsx`,
  `primitives/thread/thread.tsx`.

---

### Task 1: Side docks keep the floating panel's minimum width

**Files:**

- Modify: `packages/frontend-defaults/src/shell/panel/dock.ts`
- Test: `packages/frontend-defaults/test/e2e/launcher-place.e2e.test.tsx` (the `'dock-width': {width: 100}` step)

**Interfaces:**

- Produces: `createDock(...).minSize()` is 22.5rem in px for a side edge, 12rem for top/bottom; `size(edge)` uses the
  edge's own minimum. Signatures unchanged.

- [ ] **Step 1: Update the test**: the left dock stored at width 100 shows at `{left: 0, top: 0, width: 360, height:
  800}` and the "Resize chat width" separator has `value: {now: 360}`.
- [ ] **Step 2: Fable runs it, expect FAIL** (192):
      `cd packages/frontend-defaults && pnpm vitest run test/e2e/launcher-place.e2e.test.tsx`
- [ ] **Step 3: Implement** `DOCK_MIN_WIDTH_REM = 22.5`, `DOCK_MIN_HEIGHT_REM = 12`, picked by `isSideEdge`.
- [ ] **Step 4: Fable runs it, expect PASS.**
- [ ] **Step 5: Commit** `fix(frontend-defaults): a side dock is never narrower than the floating panel (CONCIV-128)`

### Task 2: Fluid title bar shortcuts in the preset

**Files:**

- Create: `packages/uno-preset/src/titlebar.ts` (registered with the preset's shortcuts)
- Modify: `packages/uno-preset/src/README.md` (one bullet per shortcut)
- Test: `packages/uno-preset/test/unit/titlebar.unit.test.ts` (prior art: `antfu-class-names.unit.test.ts`)

**Interfaces:**

- Produces these shortcuts. `cqi` is relative to `titlebar-frame` (the panel body); `--fold` (0..1) is set by the fold
  machine. Brackets are allowed inside preset shortcuts (as in `controls.ts`).

| Shortcut               | Must generate                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `titlebar-frame`       | `container-type: inline-size`; `display: grid`; `--titlebar-height: clamp(44px, calc(10.57px + 9.29cqi), 57px)`                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `titlebar-row`         | `grid-area: 1/1`; stacked above content; `align-self: start`; `height: var(--titlebar-height)`; `display: grid`; `grid-template-columns: var(--titlebar-side) minmax(0,1fr) var(--titlebar-side)` with `--titlebar-side` the width of the wider side (traffic lights plus Back) expressed from the button and gap values, so both sides are equal like the prototype; `align-items: center`; `padding-inline: clamp(8px,2.6cqi,14px)`; `column-gap: clamp(4px,1.6cqi,8px)`; opaque base background; `cursor: pointer` while `[data-folded]` |
| `titlebar-fold`        | `clip-path: inset(0 0 calc(var(--fold,0) * (var(--titlebar-height) - 30px)) 0)`; a 1px line-token edge at the visible bottom, `calc(var(--titlebar-height) - var(--fold,0) * (var(--titlebar-height) - 30px))`, shown only while `--fold` > 0                                                                                                                                                                                                                                                                                               |
| `titlebar-bar`         | `justify-self: center`; `width: 100%`; `max-width: 680px`; `height: clamp(30px,9cqi,40px)`; `font-size: clamp(12px,3.6cqi,14px)`; `translate: 0 calc(var(--fold,0) * -1 * (var(--titlebar-height) - 30px) / 2)` (the bar's centre meets the line's centre at full fold); background the fill token mixed toward transparent by `--fold` (`color-mix(in srgb, <fill> calc((1 - var(--fold,0)) * 100%), transparent)`)                                                                                                                        |
| `titlebar-button`      | `width`/`height: clamp(24px,6.5cqi,32px)`; `line-height: clamp(16px,4.4cqi,20px)` (icons are `1em`)                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `titlebar-bar-icon`    | `line-height: clamp(14px,4cqi,16px)`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `titlebar-status-slot` | `width: clamp(0px, calc((100cqi - 400px) * 1.15), 46px)`; `overflow: clip`; `line-height: clamp(14px,4cqi,16px)` (the status icons size from it). No opacity ramp: CSS cannot divide lengths portably, so the slot reveals by width only (the prototype also faded it)                                                                                                                                                                                                                                                                      |
| `titlebar-dot`         | the connection dot button `width`/`height: clamp(22px,7cqi,28px)`; the status dot inside it `0.5lh` square                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `titlebar-content`     | `grid-area: 1/1`; `min-height: 0`; mask transparent above the visible edge (expression as in `titlebar-fold`), opaque 20px below                                                                                                                                                                                                                                                                                                                                                                                                            |
| (removed)              | `titlebar-thread-inset` was replaced in Task 5 by `titlebar-content[data-overlay]` padding the kit's `[data-thread-viewport]` by `--titlebar-height` + 12px (no kit prop)                                                                                                                                                                                                                                                                                                                                                                   |
| `titlebar-fold-motion` | transitions only `--fold` (registered with `@property` as an inheriting `<number>`, so every expression reading it follows one animated value) on `var(--chat-duration-slow)` `var(--chat-ease-expo)`; none under reduced motion                                                                                                                                                                                                                                                                                                            |
| `titlebar-fade`        | `opacity: max(0, calc(1 - 2 * var(--fold,0)))` (added after Task 2's review)                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

- [ ] **Step 1: Write the failing test** `titlebar shortcuts generate the spec's fluid values`: generate CSS for each
      shortcut with `presetConciv()` and assert the key values, e.g. `clamp(30px,9cqi,40px)`, `minmax(0,680px)`,
      `(100cqi - 400px)`, `var(--chat-duration-slow)`, `container-type:inline-size` (match the generator's spacing).
- [ ] **Step 2: Fable runs it, expect FAIL**: `TURBO_CONCURRENCY=70% turbo run test --filter=@internal/uno-preset`
- [ ] **Step 3: Implement** `titlebar.ts`; colours only from the closed token set.
- [ ] **Step 4: Fable runs it, expect PASS.**
- [ ] **Step 5: Commit** `feat(uno-preset): fluid title bar shortcuts (CONCIV-128)`

### Task 3: The `TitleBar` compound and its layout stories

**Files:**

- Create: `packages/frontend-defaults/src/shell/title-bar/title-bar.tsx`, `title-bar.stories.tsx`

**Interfaces:**

- Consumes: Task 2 shortcuts.
- Produces: `TitleBar.Root` (`titlebar-frame`, provides `TitleBarContext`); `TitleBar.Bar` (the `<header>`,
  `titlebar-row titlebar-fold`, spreads element attributes such as the drag-handle props); `TitleBar.Start` (items
  pushed to its end), `TitleBar.Center`, `TitleBar.End` (items at its start); `TitleBar.Content` (`titlebar-content`; `data-overlay` while a chat thread is registered: without it the content is padded below the row and unmasked, with it the thread scrolls under the row and the mask applies);
  `TitleBar.Keep` and `TitleBar.Fade` (`asChild` markers for what stays in the folded line and what fades);
  `useTitleBar(): TitleBarApi | undefined`. Parts carry `data-scope="title-bar"` and `data-part`.

- [ ] **Step 1: Write the failing stories** (title `conciv/shell/TitleBar`), rendering `TitleBar.Root > Bar(Start(buttons
  "Close chat", "Back"), Center(a frame with Fade button "Connection", Keep text "page-explanation-request", Fade
  button "Reload"), End(buttons "New session", "Session options")) + Content`. Stories `Wide` (500px) and `Narrow`
      (360px), play:

  ```ts
  const bar = c.getByRole('banner').getBoundingClientRect()
  const centre = c.getByText('page-explanation-request').closest('[data-part="center"]')!.getBoundingClientRect()
  expect(Math.abs(centre.left + centre.width / 2 - (bar.left + bar.width / 2))).toBeLessThan(2)
  expect(c.getByRole('button', {name: 'Close chat'}).getBoundingClientRect().left).toBeGreaterThan(bar.left)
  expect(c.getByRole('button', {name: 'Session options'}).getBoundingClientRect().right).toBeLessThan(bar.right)
  ```

  Story `Sweep` (Review Focus 5): the play widens the frame from 340 to 560px in 2px steps and asserts the banner's
  height, the centre's width and the name's left each change by at most 3px per step.

- [ ] **Step 2: Fable runs them, expect FAIL**: `TURBO_CONCURRENCY=70% turbo run test --filter=conciv-storybook`
- [ ] **Step 3: Implement** `title-bar.tsx`.
- [ ] **Step 4: Fable runs them, expect PASS** (axe included: the preview runs a11y as `error`).
- [ ] **Step 5: Commit** `feat(frontend-defaults): TitleBar compound, one Safari row (CONCIV-128)`

### Task 4: The thread exposes the reader's scroll, handed up through the pane

**Files:**

- Modify: `packages/ui-kit-chat/src/behaviors/create-thread-virtualizer.ts`, `primitives/thread/viewport-context.tsx`,
  `primitives/thread/thread.tsx`
- Modify: `packages/frontend-defaults/src/app/pane-context.ts`, `app/pane-session.ts`, `app/pane-provider.tsx`,
  `pane/chat-pane.tsx`
- Test: story `ReaderScroll` in `title-bar.stories.tsx` (a real styled `Thread`, seeded long chat, in `TitleBar.Content`)

**Interfaces:**

- Produces in ui-kit-chat: `export type ReaderScroll = {readonly travel: number; readonly direction: 'forward' |
  'backward' | null; readonly scrolling: boolean}`; `ThreadScroller.readerScroll: Accessor<ReaderScroll>`;
  `ViewportContextValue.readerScroll: Accessor<ReaderScroll>` (an idle value without a scroller).
- Produces in frontend-defaults: `PaneContextValue.chatThread: Accessor<ViewportContextValue | undefined>`;
  `PaneContextValue.showChatThread(viewport: ViewportContextValue): void` (registers its own `onCleanup`).
- Rule (decision 27): travel comes from `scrollTop`; each write the virtualizer makes itself (landing, gliding,
  `scrollToFn` size `adjustments`, prepend anchoring) moves the last known position at write time; steps count only
  while `readerInput` is `touched | holding | aiming-at-end`; `scrolling` turns false on native `scrollend`.

- [ ] **Step 1: Write the failing story** `ReaderScroll`: the play wheels the thread with CDP `Input.dispatchMouseEvent`
      `type: 'mouseWheel'` (prior art `packages/frontend-defaults/test/utils/launcher-place.ts:82-93`) and checks Review
      Focus 1 and 2 through the page: after rows above the viewport grow, and after older pages prepend, the reader's
      first visible message is unchanged and the banner's visible height is unchanged.
- [ ] **Step 2: Fable runs it, expect FAIL.**
- [ ] **Step 3: Implement** the exposure and the pane slot; `chat-pane.tsx` registers the viewport from a part inside
      `Thread` (the inset comes from the preset, see the table). As built: the story moved into Task 5's `FoldJourney`; a play cannot reach CDP in the Storybook UI, so plays drive the reader with Tab.
- [ ] **Step 4: Fable runs it, expect PASS.**
- [ ] **Step 5: Commit** `feat(ui-kit-chat): the thread exposes the reader's scroll (CONCIV-128)`

### Task 5: The fold machine

**Files:**

- Create: `packages/frontend-defaults/src/shell/title-bar/fold.{types,machine,connect,dom,anatomy}.ts`, `fold.ts`
- Modify: `title-bar.tsx` (Root runs the machine; Bar, Keep, Fade spread its props), `title-bar.stories.tsx`

**Interfaces:**

- Consumes: Task 4 `ReaderScroll`; `ViewportContextValue.isAtBottom`.
- Produces `FoldProps` on `TitleBar.Root`: `reader: Accessor<ReaderScroll>`, `atEnd: Accessor<boolean>`, `resetKey:
  Accessor<string>` (a change resets to full: session id plus view), `enabled: Accessor<boolean>` (a thread is
  registered).
- Produces `FoldApi`: `fold: number`; `roomy: boolean` (frame ≥ 440px, from zag `resizeObserverBorderBox` in
  `fold.dom.ts`, used by Task 6's card rows, never for layout); `getRootProps()` (`--fold`, `data-folded`; transition on via `titlebar-fold-motion` except while following the reader);
  `getBarProps()` (also carries `data-folded`, which `titlebar-row` styles); `getKeepProps()`; `getFadeProps()` (the `titlebar-fade` class, `pointer-events-none` from half fold, never `inert`, so keyboard focus can reach it and open the bar; no inline opacity);
  `hold(source: string)`, `release(source: string)` for popups that portal outside the header.
- Machine:

| From                              | Event                        | Guard                | To / action                                                                                            |
| --------------------------------- | ---------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------ |
| any                               | `RESET`, `enabled` false     |                      | `open`, fold 0                                                                                         |
| `open`, `following`               | `TRAVEL` delta > 0           | no hold, not peeking | `following`, fold += delta / reach, clamped, no transition                                             |
| `following`, `settling`, `folded` | `TRAVEL` delta < 0, `AT_END` |                      | `open`, with transition                                                                                |
| `following`                       | `SCROLL_END`                 |                      | `settling` (effect: grace 100ms)                                                                       |
| `settling`                        | grace done                   | 0 < fold < 1         | last direction forward: `folded`, else `open` (transition)                                             |
| `settling`                        | `TRAVEL`                     |                      | `following` (grace cancelled)                                                                          |
| `following`, `folded`             | `POINTER_ENTER`              |                      | effect: intent = `--chat-show-delay`, then `peeking` (remember fold, open)                             |
| `peeking`                         | `POINTER_LEAVE`, `FOCUS_OUT` | no hold left         | effect: pause 160ms, then the remembered fold                                                          |
| any but `open`                    | `FOCUS_IN`                   |                      | `peeking`                                                                                              |
| any                               | `CLICK`                      | pointer moved < 3px  | `open` (fold 0, rest 0): leaving does not fold it back; the next forward step folds normally (spec 17) |
| any                               | `HOLD` / `RELEASE` (source)  |                      | track sources; while any is held nothing folds                                                         |

`reach` = header height − 30px, read in `fold.dom.ts` when a fold starts (its only layout read).

- As built (Task 5 review): only keyboard focus (`:focus-visible`) opens the bar and blocks folding; a mouse click that leaves focus on a header button does not. A press cancels the hover intent. `HOLD` while folded opens the bar. The journey asserts relations (banner shrinks by the distance read) and drives the reader with Tab; Task 7 adds the real wheel in a Vitest journey.
- Holds (decision 21): the address focused or its list open, a rename running, the dot card open, the session menu
  open, the status group spread, the address slide-back. Each owner calls `hold`/`release` from its own open change.

- [ ] **Step 1: Write the failing play journey** `FoldJourney` (one story, consecutive steps; Review Focus 3–4): full
      → wheel down 30px (the banner's visible height shrinks by 30px; the first message's top moves exactly with the
      wheel) → stop (finishes folded: "page-explanation-request" visible, "Reload" not visible) → wheel up 12px (full) →
      wheel to folded, hover the banner (full after the delay), leave (folded) → Tab to "Back" (full while focused) →
      click the banner (full; wheel up then down 5px stays full until the next wheel down) → press and drag the banner
      40px (fold unchanged) → open "Connection", wheel the thread (stays full) → wheel to the end (full). Assert with
      `toBeVisible`, accessible names and banner boxes only.
- [ ] **Step 2: Fable runs it, expect FAIL.**
- [ ] **Step 3: Implement** the machine and connect. Root turns `reader`/`atEnd` changes into `TRAVEL`, `SCROLL_END`,
      `AT_END`; Bar sends pointer and focus events and `CLICK` for a press that did not move.
- [ ] **Step 4: Fable runs it, expect PASS** in Chromium and Firefox.
- [ ] **Step 5: Commit** `feat(frontend-defaults): the title bar folds with the reader's scroll (CONCIV-128)`

### Task 6: The dot card's rows and the session load error item

**Files:**

- Create: `packages/frontend-defaults/src/shell/title-bar/site-card.tsx`
- Modify: `shell/address-bar.tsx`, `shell/core-titlebar-items.ts`, `title-bar.stories.tsx`
- Test: story `SiteCard`; a step in `packages/frontend-defaults/test/e2e/sessions.e2e.test.tsx` for the app flows
  (prior art: its "Couldn't load sessions" step)

**Interfaces:**

- Consumes: `FoldApi.roomy`, `hold`/`release`.
- Produces: `SiteCard.Row` (`asChild` row: icon, label, the card row look); `SiteCard.StatusRows` (each `TitlebarItem`
  as a row: `1em` icon, label, tone; activating runs `run`; rendered only while `roomy` is false).
- Address bar: no pencil; the card's first row "Rename session" starts the existing rename field (the address bar owns
  Ark `Editable`'s controlled `edit` state); Reload/Stop inside the bar with `titlebar-bar-icon`; the connection dot with `titlebar-dot`. Shortcuts sit in the `shortcuts` layer, before utilities, so remove the utility they replace on the same element (`size-7` from `SITE`, Back's and the row buttons' `size="icon"` sizing); the dot, the status
  group (in a `titlebar-status-slot`) and Reload/Stop are `TitleBar.Fade`; the name is `TitleBar.Keep`; the card's
  open change calls `hold('site')`/`release('site')`. The idle name's position (`readRest`, decision 8) becomes the
  centred position clamped to `[0, fieldWidth - shown]` with `room = fieldWidth`. The field clips its text (`overflow-hidden`) so a focused address never runs under Reload; in the rename row the parent path truncates at half the row (`min-w-0 max-w-1/2 truncate`). The status group's glyph sizes from
  its text (the `1em` icon rule replaces `size-3.75`, decision 7).
- Core item while the session query errors: `{id: 'session-unavailable', label: 'Couldn’t load this session', icon:
  'triangle-alert', tone: 'danger', run: () => void session.refetch()}`.

- [ ] **Step 1: Write the failing tests.** Story `SiteCard`: at 360px the open card lists the status rows, at 500px it
      does not; activating a row calls its `run` (`fn()` from `storybook/test`). e2e step: the fake engine fails
      `sessions.get`; a button named "Couldn’t load this session" shows in the status group; clicking it retries and it
      goes away; then "Connection" → "Rename session" focuses a textbox holding the session's title.
- [ ] **Step 2: Fable runs both, expect FAIL.**
- [ ] **Step 3: Implement**; delete the toolbar `PaneAlert` and `TOOLBAR_FILL`, and `RenameButton`.
- [ ] **Step 4: Fable runs both, expect PASS.**
- [ ] **Step 5: Commit** `feat(frontend-defaults): session actions in the connection card, load error as a status item (CONCIV-128)`

### Task 7: Wire the one-row header into the panel and update the journeys

**Files:**

- Modify: `shell/session-header.tsx`, `routes/panel._authed.$sessionId.lazy.tsx`, `shell/panel/position-menu.tsx` (the
  card row trigger by `asChild` composition, no `row` flag), `shell/README.md`
- Modify journeys that find the old header: `packages/frontend-defaults/test/e2e/{launcher-place,shell,pane,sessions,
  settings,agent,composer}.e2e.test.tsx`, `test/utils/launcher-place.ts`, root `e2e/vite-react/test/{browser-controls,
  pop-out-refused,reload}.spec.ts`
- Create: `.changeset/<name>.md`

**Interfaces:**

- Layout: `TitleBar.Root` (fold props from `usePane().chatThread()`, `resetKey` from the session id and view) holds
  `TitleBar.Bar` (drag-handle props) → `Start` (traffic lights with a `relative before:absolute before:-inset-1.25`
  hit area, Back) / `Center` (`AddressBar`) / `End` (New session; Session options popover, placement `bottom-end`,
  keeping `persistentElements` for Back), and `TitleBar.Content` (`NoticeSurface`, `PluginRegion`, `Outlet`). The
  `StatusBar` stays below, outside the frame. The session menu's open change calls `hold('sessions')`/`release`.

- [ ] **Step 1: Update the journeys** to the new places (Settings and Panel position inside "Connection") without
      weakening any assertion; add to `shell.e2e` "the side dock cannot be dragged narrower than 360px".
- [ ] **Step 2: Fable runs** `TURBO_CONCURRENCY=70% pnpm test:affected`, expect the updated journeys to FAIL.
- [ ] **Step 3: Implement** the wiring; delete the old toolbar, `HistoryButtons`, `SettingsToggle` and the two-row
      `RAIL`.
- [ ] **Step 4: Fable runs** `pnpm test:affected`, `pnpm typecheck:affected`, `pnpm lint`, `fallow audit --format json
  --quiet --explain --gate-marker agent`, builds the widget, and checks the tanstack example against main in
      Chromium and Firefox at 360 and 500px: full, folded, hover, focus, card open, docked left, plugin view, Settings.
- [ ] **Step 5: Commit** `feat(frontend-defaults): the session header is one Safari row (CONCIV-128)`
