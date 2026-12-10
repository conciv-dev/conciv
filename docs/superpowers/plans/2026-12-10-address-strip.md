# Address Strip Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> In this repo plan work runs on herdr lanes; lanes run no tests, the orchestrator runs every test.

**Goal:** While the reader scrolls down the chat thread, the address bar shrinks in step to a strip and snaps; it
comes back on scroll up, at the bottom, and on hover, focus and click (FIR-128).

**Architecture:** ui-kit-chat's thread passes on what TanStack Virtual already tracks (scroll offset, direction,
scrolling) while the reader scrolls, as plain reactive state in its viewport context (spec decision 26). The chat pane hands that context up through the pane
context. The session header owns a pure transition `stripTransition(state, event)`, runs it with timers outside, and
gives the address bar a collapse amount 0..1; the header's height change is given back to the thread as the thread's
own write, if Task 0's spike lets Omri pick that (spec decision 24), so content tracks the input 1:1.

**Tech Stack:** Solid, `@solid-primitives/timer`, `@solid-primitives/event-listener`, WAAPI, UnoCSS preset tokens,
vitest browser mode (Chromium) with CDP input.

**Spec:** `docs/specs/address-strip.md` (FIR-128 reconciled with #1509; Omri's answers are decisions 18-27). Two
questions still wait for a mockup (the status group in the strip, the timings); this plan assumes their
recommendations, and a different answer changes Tasks 1 and 3 before work starts. The no-jump method waits for Task 0.

**Base:** branch `feat/address-strip`, on main (`2405cd42f6`, #1509 merged).

## Global Constraints

- No change to ui-kit-system. ui-kit-chat changes only in the thread's viewport context and virtualizer.
- State is a pure transition `(state, event) => state`; timers, WAAPI and DOM writes run outside it.
- Functions, not classes; no IIFEs; no `any`, `as` or `@ts-ignore`; no raw `createSignal`/`createEffect` in new
  code (`createMemo`, `@solid-primitives/*`).
- UnoCSS classes from the preset's tokens; optical spacing; no new `.css` files or rules; no code comments.
- Whatever creates a resource releases it (its own `onCleanup`): the function that hands the thread up takes it back; no caller puts another's release in its own `onCleanup`.
- Snap is instant under `prefersReducedMotion()`; following the scroll is never animated.
- Testing: ONE frontend-defaults browser e2e journey, real input, fake engine; no unit test of the transition.
- Lanes commit locally only: no push, no PR.

## Review Focus

1. Older pages loading while the reader scrolls up near the start: the virtualizer's size correction moves
   `scrollTop` thousands of px forward while `readerInput` is still `touched`. Read raw, that is a big `forward`
   delta that collapses the bar mid scroll-up (against decisions 4 and 25). `travel` sums only the reader's steps
   (Task 1 Step 3); pinned in Task 2 (scroll up until older pages load: the bar stays full).
2. Row-size corrections while the reader scrolls (rows above measured late): no strip movement, since they are the
   thread's own writes. Pinned in Task 1, step "wheel down part way".
3. The bar's own height change fed back as scroll: the compensation write must never come back as a reader delta, or
   the bar runs away. Pinned in Task 1 (the bar shrinks by exactly the wheel distance, not twice).
4. A stream that follows the end while the bar is a strip: the strip stays, then opens when the end is reached.
   Pinned in Task 2.
5. Opening a header popover or renaming while the bar is mid-collapse: the bar opens and holds. Pinned in Task 3
   (rename step).
6. Switching session while a strip: the new session opens full. Pinned in Task 4.

---

### Task 0: Spike: does giving the height back as a scroll write break wheel smoothing and momentum?

Throwaway, uncommitted, in `../aidx-strip`. Before Task 1, because its answer picks the no-jump method (spec decision 24).

- [ ] **Step 1:** In the running app (tanstack example, a long seeded chat), on each reader `scroll` event shrink a
      test element above the thread by the scroll distance (up to 16px) and write the thread's `scrollTop` back by the
      same amount.
- [ ] **Step 2:** In Chromium and Firefox, with a mouse wheel (smooth scrolling on) and a trackpad flick, record a
      video and the scroll offsets per frame: does the smooth-wheel animation or the momentum stop or stutter at the
      write?
- [ ] **Step 3:** Report to Omri with the videos: compensation as recommended, or the overlay. Delete the spike.

### Task 1: The thread reports the reader's scroll; the bar follows it, snaps, and nothing jumps

**Files:**

- Modify: `packages/ui-kit-chat/src/primitives/thread/viewport-context.tsx`
- Modify: `packages/ui-kit-chat/src/primitives/thread/thread.tsx:50-71,200-212`
- Modify: `packages/ui-kit-chat/src/behaviors/create-thread-virtualizer.ts`
- Modify: `packages/frontend-defaults/src/app/pane-context.ts`, `src/app/pane-session.ts`, `src/app/pane-provider.tsx`
- Modify: `packages/frontend-defaults/src/pane/chat-pane.tsx:622`
- Create: `packages/frontend-defaults/src/shell/address-strip.ts`
- Modify: `packages/frontend-defaults/src/shell/session-header.tsx`, `src/shell/address-bar.tsx`
- Test: `packages/frontend-defaults/test/e2e/address-strip.e2e.test.tsx` (new), `test/utils/native-wheel.ts` (new)

**Interfaces:**

- Produces, ui-kit-chat (exported from `ui-kit-chat.tsx` with the existing viewport exports):
  ```ts
  export type ReaderScroll = {
    readonly travel: number // the reader's own scroll travel, summed from reader steps only (own writes never count)
    readonly direction: 'forward' | 'backward' | null
    readonly scrolling: boolean
  }
  // ViewportContextValue gains:
  readerScroll: Accessor<ReaderScroll> // the virtualizer's scrollOffset, scrollDirection, isScrolling,
  //                                      updated only while the reader scrolls (decision 26)
  absorb: (pixels: number) => void     // scrollTop -= pixels as the thread's own write (only if Task 0 picks it)
  ```
  `ThreadScroller` gains `readerScroll` and `absorb` to back them. No events, no listeners, no new dependency.
- Produces, frontend-defaults: `PaneContextValue` gains
  `chatThread: Accessor<ViewportContextValue | undefined>` and
  `showChatThread: (viewport: ViewportContextValue) => void` (registers its own `onCleanup` under the caller's owner that empties the slot).
- Produces, `shell/address-strip.ts`:

  ```ts
  export type StripHold = 'click' | 'hover' | 'focus' | 'popup' | 'rename' | 'group'
  export type StripState = {readonly collapse: number; readonly before: number; readonly holds: ReadonlySet<StripHold>}
  export type StripEvent =
    | {type: 'scrolled'; delta: number; height: number} | {type: 'settled'}
    | {type: 'reached-bottom'}
    | {type: 'held'; hold: StripHold} | {type: 'released'; hold: StripHold}
    | {type: 'reset'}
  export const STRIP_FULL: StripState
  export function stripTransition(state: StripState, event: StripEvent): StripState
  export function useAddressStrip(input: {thread: Accessor<ViewportContextValue | undefined>}): {
    collapse: Accessor<number>
    hold: (hold: StripHold) => void
    release: (hold: StripHold) => void
  }
  ```

  `height` is the collapsible distance in px (full height minus strip height), so `delta / height` is the collapse
  step. `AddressBar` gains `collapse: number` and `onHold` / `onRelease` props.

- [ ] **Step 1: Write the native wheel helper and the journey's first steps (failing)**

  `test/utils/native-wheel.ts`: `export async function wheel(options: {at: Element; deltaY: number}): Promise<void>`
  sends CDP `Input.dispatchMouseEvent` `{type: 'mouseWheel', x, y, deltaX: 0, deltaY}` at the element's centre,
  scaled through `window.frameElement` like `launcher-place.ts:82-93`.

  ```ts
  describe('the address bar shrinks to a strip while the reader scrolls down the chat', () => {
    test('…', async () => {
      await page.viewport(1280, 500)
      // seed 26 turns like pane.e2e.test.tsx:77-89, mount at SESSION_ADDRESS
      const rename = page.getByRole('button', {name: 'Rename session'})
      const settings = page.getByRole('button', {name: 'Settings'})
      const log = screen.getByRole('log')
      await expect.element(rename).toBeVisible()
      await wheel({at: log, deltaY: -1500}) // from the end into the middle of the history: still full
      await expect.element(rename).toBeVisible()
      const top = log.getBoundingClientRect().top // the thread's top edge = the header's bottom
      const reference = screen.getAllByRole('article').at(-3)
      const before = reference.getBoundingClientRect().top
      await wheel({at: log, deltaY: 6})
      await expect.poll(() => log.getBoundingClientRect().top).toBe(top - 6) // the bar is 6px shorter
      expect(reference.getBoundingClientRect().top).toBe(before - 6) // the content moved by the wheel, not 12
      await wheel({at: log, deltaY: 4}) // 10 of 16px: past half
      await expect.element(rename).not.toBeVisible() // snapped to the strip after settle
      await expect.element(settings).not.toBeVisible()
      await expect.element(rename).toBeInTheDocument() // still in the accessibility tree
    })
  })
  ```

  (Geometry reads: allowed for this journey, spec decision 27.)

- [ ] **Step 2: Run it, expect FAIL** — `pnpm vitest run test/e2e/address-strip.e2e.test.tsx` in
      `packages/frontend-defaults`: the bar height stays `full`.

- [ ] **Step 3: ui-kit-chat state.** `travel` is continuous, with the accounting done at write time. The thread
      keeps `lastOffset`; on every `onChange` (already wired to `update()`) it takes
      `step = instance.scrollOffset - lastOffset`, sets `lastOffset = instance.scrollOffset`, and adds `step` to
      `travel` only when `readerInput` is `touched | holding | aiming-at-end` (`readerInput` alone decides; no offset
      matching). Every synchronous own write (`landAt`, stream-following, `scrollToFn` corrections from rows resizing
      above or older pages loading, `absorb`) does `lastOffset += written - element.scrollTop`, read just before the
      write, so the next `step` already excludes it however scroll events coalesce. The smooth glide (`glideToEnd`)
      runs with `readerInput` at `gliding-to-end`, so its frames never count. `direction` is the sign of the last
      reader `step`, never `instance.scrollDirection`. The store `{travel, direction, scrolling: instance.isScrolling}`
      always takes `scrolling: false` (settle). `absorb(pixels)` is an own write of `scrollTop - pixels`. `Root` puts
      `readerScroll` and `absorb` in the context value.

- [ ] **Step 4: Hand the thread up.** `createPaneSession` holds the slot (`createStore` of one field); `PaneProvider` (pop-out and quick panes) gets the same two fields. In `chat-pane.tsx`, inside `<Thread>`,
      a component reads `useThreadViewport()` and calls `pane.showChatThread(viewport)`.

- [ ] **Step 5: The transition and the runner.** `stripTransition`: `scrolled` adds `delta / height` (clamped 0..1)
      only with no holds; a negative delta goes to 0 (decision 3, "even a little"); `settled` snaps (`< 0.5` to 0, else
      1); `reached-bottom` / `reset` go to 0 and drop `click`; `held` records `before` (on hover/focus)
      and forces 0; `released` of the last hover/focus hold returns to `before`. `useAddressStrip` feeds it from
      `thread().readerScroll()` (a `createMemo` that keeps the previous `travel`: `scrolled` with the `travel` difference
      while `scrolling`, `settled` when `scrolling` turns false) and `isAtBottom()`, and after each change calls
      `thread().absorb(previousHeight - nextHeight)` so the content moves only with the wheel.

- [ ] **Step 6: Render.** `SessionHeader` calls `useAddressStrip({thread: pane.chatThread})` and passes `collapse`
      to `AddressBar`. The bar's height is `40 - 16 * collapse` px and its content is scaled as one (spec decisions 18-19; the status group per open question 1),
      the pencil and settings fade by opacity and keep their place. The snap from `settled` plays as WAAPI on the height,
      340ms `POWER3_OUT`, 0ms under `prefersReducedMotion()`.

- [ ] **Step 7: Run it, expect PASS** — same command.

- [ ] **Step 8: Gates and commit.** `turbo run typecheck --filter=@conciv/ui-kit-chat --filter=@internal/frontend-defaults`,
      `pnpm lint`, `pnpm format`, fallow audit, then
      `git commit -m "feat(frontend-defaults): the address bar follows the reader's scroll down to a strip (FIR-128)"`.

### Task 2: Scroll up, the bottom, and the thread's own scrolling

**Files:**

- Modify: `packages/frontend-defaults/src/shell/address-strip.ts`
- Test: `packages/frontend-defaults/test/e2e/address-strip.e2e.test.tsx`

**Interfaces:** Consumes Task 1's `StripEvent`, `useAddressStrip`, `wheel`.

- [ ] **Step 1: Extend the journey (failing where marked)**

  ```ts
  await wheel({at: log, deltaY: -2})
  await expect.element(rename).toBeVisible() // scroll up a little: full
  await wheel({at: log, deltaY: 40})
  await expect.element(rename).not.toBeVisible()
  await wheel({at: log, deltaY: 100_000}) // to the bottom
  await expect.element(rename).toBeVisible()
  // at the bottom (full), a reply streams and the thread follows it: the bar stays full
  engine.reply(FakeLLM.text('A streamed answer'))
  await sendFromElsewhere(engine, 'One more question')
  expect(await screen.findByText('A streamed answer')).toBeVisible()
  await expect.element(rename).toBeVisible()
  // scroll up into history until older pages load: the size correction is the thread's own write, the bar stays full
  await wheel({at: log, deltaY: 40})
  await expect.element(rename).not.toBeVisible()
  await browserInput.keyboard('{Home}') // reader input; reaches the start, older pages load (pane.e2e.test.tsx:96-98)
  expect(await screen.findByRole('article', {name: 'You: Question 1'})).toBeVisible()
  await expect.element(rename).toBeVisible()
  // from a strip in history, Latest glides down: the strip stays until it arrives, then opens
  await wheel({at: log, deltaY: -1500})
  await wheel({at: log, deltaY: 40})
  await expect.element(rename).not.toBeVisible()
  await page.getByRole('button', {name: 'Scroll to bottom', includeHidden: true}).click()
  await expect.element(rename).toBeVisible()
  await wheel({at: log, deltaY: -40}) // after the glide, a scroll up: the glide's distance never counts as travel
  await expect.element(rename).toBeVisible()
  ```

- [ ] **Step 2: Run, expect FAIL** at the first unmet step.
- [ ] **Step 3: Implement** whatever the run shows missing in the runner's feed: any `backward` direction while
      the reader scrolls opens the bar wherever the thread is (decision 25, no top trigger); `reached-bottom` on
      `isAtBottom()` turning true, wherever the scroll came from.
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Gates and commit** `feat(frontend-defaults): the strip opens on scroll up and at the bottom (FIR-128)`.

### Task 3: Hover, focus, click and what holds the bar open

**Files:**

- Modify: `packages/frontend-defaults/src/shell/address-strip.ts`, `src/shell/address-bar.tsx`,
  `src/shell/session-header.tsx`, `src/shell/status-group.tsx`
- Test: `packages/frontend-defaults/test/e2e/address-strip.e2e.test.tsx`

**Interfaces:**

- Consumes `hold` / `release` from Task 1.
- Produces: `StatusGroup` gains `armed: boolean` (false while the bar is not full: no spread, no card timers;
  turning true under a resting pointer spreads it, spec decision 20) and `onSpreadChange: (spread: boolean) => void`
  (the `group` hold). `SiteInfo`'s popover reports `onOpenChange` as the `popup` hold; the session menu's
  `sessionMenu.open()` likewise; `field.naming` is the `rename` hold; `field.editing || field.open || field.sliding`
  plus the slide-back (spec decision 22) is the `focus` hold.

- [ ] **Step 1: Extend the journey (failing)**

  ```ts
  const address = page.getByRole('combobox', {name: 'Widget URL'})
  // from a strip:
  await user.hover(address.element())
  await expect.element(rename).toBeVisible() // after the 150ms intent, polled, no sleep
  await user.unhover(address.element())
  await expect.element(rename).not.toBeVisible() // after the 160ms pause, back to the strip
  await user.tab() // into the address from the toolbar
  await expect.element(rename).toBeVisible()
  await user.tab({shift: true})
  await expect.element(rename).not.toBeVisible() // spec decision 21
  await user.click(address.element())
  await user.keyboard('{Escape}') // close the suggestion list; a second Escape would close the panel
  await user.click(log) // leave the address: focus out, the click still holds
  await user.unhover(address.element())
  await expect.element(rename).toBeVisible() // a click holds until the next wheel down
  await user.click(rename) // renaming holds too
  await wheel({at: log, deltaY: 40})
  await expect.element(page.getByRole('textbox', {name: /name/i})).toBeVisible()
  await user.keyboard('{Escape}')
  await wheel({at: log, deltaY: 40})
  await expect.element(rename).not.toBeVisible()
  ```

- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.** Hover intent 150ms and leave pause 160ms with `makeTimer` in `useAddressStrip`
      (`on:pointerover` / `on:pointerout` on the bar: the widget lives in a shadow root, delegated `onPointerOver` never
      fires). `on:focusin` / `on:focusout` on the bar. A click on the strip holds `click` until the next positive
      `scrolled`. The group folds first, then the pause starts (decision 9).
- [ ] **Step 4: Run, expect PASS**, and rerun `test/e2e/titlebar-status.e2e.test.tsx` (the group's own journey).
- [ ] **Step 5: Gates and commit** `feat(frontend-defaults): hover, focus and click open the strip; popups and renaming hold it (FIR-128)`.

### Task 4: Resets, the plugin view, and the test budget

**Files:**

- Modify: `packages/frontend-defaults/src/shell/address-strip.ts`, `packages/frontend-defaults/package.json`
  (`conciv.testBudget` 143 → 144)
- Test: `packages/frontend-defaults/test/e2e/address-strip.e2e.test.tsx`

- [ ] **Step 1: Extend the journey (failing)** — from a strip, open a sample plugin's view tab (a plugin from
      `test/utils/sample-plugins.ts` that adds a view): `rename` visible; back to Chat: visible; switch session through
      the session menu from a strip: the new session opens full.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** `reset` when `chatThread()` goes undefined (the chat pane released it), when the session
      id changes, and when the thread cannot scroll (a thread that grows to fit, by a resize or a shorter history, sits at the bottom,
      so `reached-bottom` covers it; no extra signal).
- [ ] **Step 4: Run, expect PASS**; then `turbo run test --filter=@internal/frontend-defaults` and
      `turbo run test --filter=@conciv/ui-kit-chat` (both green), and the calm perf gate
      `pnpm --filter @internal/frontend-defaults test:perf` in Chromium (the thread changed).
- [ ] **Step 5: Test budget account** (for the PR body): one new case,
      `address-strip.e2e.test.tsx` › the journey. Checked `pane.e2e.test.tsx` › "a long saved session" (scrolls a long
      thread, but asserts loading and Latest, nothing in the header) and `titlebar-status.e2e.test.tsx` (the group on a
      full bar, no scroll); folding the strip into either would mix two flows in one `describe`. Raise 143 → 144.
- [ ] **Step 6: Gates and commit** `feat(frontend-defaults): the address bar resets to full off the chat and on a new session (FIR-128)`.
