# The address bar shrinks to a strip while you scroll down the chat (FIR-128)

Status: decided by Omri on 2026-12-09 (Linear FIR-128). This file holds only his decisions, reconciled with what the
title bar status work built (PR #1509, `docs/specs/titlebar-status.md`, decisions 1-26). Anything not here is not
decided yet. The open questions at the end are NOT decisions: each waits for Omri.

## Problem

The session header takes two full rows at the top of the panel: the browser toolbar, then the address bar (the
connection dot, the status group, the centred address, the pencil and the settings toggle). When you read back
through a long chat, above all in a docked drawer about 400px tall, the address bar keeps a large slice of the
height, yet it is the row you need least while reading.

## Decisions (FIR-128, 2026-12-09)

1. **Safari's address bar, plus hover and keyboard focus**, because the panel runs on desktop. A strip, never a full
   hide. The browser toolbar row above it never changes.
2. **It follows your scroll.** When you scroll the chat thread down yourself, the address bar shrinks in step: scroll
   10px and it is 10px smaller. When your scrolling stops, it snaps fully open or fully to the strip, whichever is
   nearer: below half collapsed snaps open, at or past half snaps to the strip. A trackpad's momentum is followed the
   same way, and the snap waits until the scroll settles.
3. **The full bar comes back** when you scroll up (even a little; no separate "top of the thread", decision 25), reach
   the bottom (the newest message), click the strip, hover the strip (after about a 150ms intent delay), or move keyboard focus into
   it.
4. **Only your own scrolling counts.** When the thread scrolls itself (a reply streams and the thread follows it, the
   Latest button glides you down, a send lands you at the end), the bar stays as it is. Reaching the end that way
   still counts as reaching the bottom, so the bar opens there.
5. **Only the chat thread drives it.** Plugin views and Settings always show the full bar. Leaving the chat view, a
   session change, and a thread that can't scroll all reset it to full.
6. **What the strip shows:** the connection dot (still pulsing during a run), the status group when it has items, and
   the current page, centred like the full bar's (title bar decisions 5, 12, 23). The pencil and the settings toggle
   are hidden visually but stay in the accessibility tree; focusing one opens the bar. Collapsing is only visual: the
   bar keeps its name and controls for screen readers and for an agent acting by label.
7. **A warning never disappears because you scrolled.** The status group stays in the strip, at the strip's size. With
   no items there is no group, as in the full bar.
8. **One hover at a time.** Hovering the strip opens the full bar first. The status group spreads only from the full
   bar, on its own hover or focus (title bar decision 16). A pointer resting on the group while the strip is still
   opening does not start the group's timers until the bar is full.
9. **Leaving.** Leaving a hover-opened bar shrinks it after a short pause, back to the collapse it had before, unless
   an upward scroll or an end opened it meanwhile. When the group is spread, the group folds back first, then the
   bar's pause starts. A click on the strip keeps the bar open until the next scroll down.
10. **Never collapses while** the address is focused or its suggestion list is open, a rename is in progress, a header
    popover anchored to the bar (the connection popover, the session menu) is open, or the status group is spread out
    or shows a card. The engine locking and focus moving to the lock icon counts as focus in.
11. **No jump.** The header's height change never moves the content under the reader: the thread content tracks the
    input 1:1 while the bar shrinks.
12. **Reduced motion:** the snap is instant. Following the scroll is not an animation and stays.
13. **Dragging and resizing.** The strip is still the panel's drag handle. Resizing or docking the panel keeps the
    bar's state, unless the resize brings you to an end of the thread.
14. **One owner.** The session header owns the collapse state; the address bar renders full or strip from it. The
    state is a pure transition `(state, event) => state`; timers run outside it. It holds how far the bar is collapsed
    (0 to 1) and what holds it open (click, hover, focus, an open popup, a rename).
15. **Where "your own scroll" comes from.** The chat thread's scroller in ui-kit-chat already tells the reader's input
    (wheel, touch, keys, pointer) from its own writes (`landOnEnd`, `glideToEnd`, following a stream). The header
    reads the thread's judgement through the thread's viewport context, handed up through the pane context; nothing
    re-derives who scrolled from raw scroll events. Other views hand nothing up, so the bar stays full there.
16. **Kits.** No change to ui-kit-system. ui-kit-chat changes only to expose what the thread knows. Styling with
    UnoCSS classes from the preset's tokens, optical spacing, no new CSS.
17. **Testing:** one frontend-defaults browser e2e journey (no unit tests of the transition), fake engine, a seeded
    long thread, real input (wheel, hover, keyboard), asserting what a person sees: strip versus full bar, and the
    content not jumping. Steps in one test: open a long chat (full); wheel down part way (shrinks in step); stop at
    the threshold (snaps); wheel up a little (full); wheel down to the strip, hover (full after the delay), leave
    (strip); Tab into the address (full while focused); click the strip (full until the next wheel down); wheel to
    the bottom (full); a streamed reply that follows the end leaves the bar alone; switch to a plugin view (full).

## Out of scope

- The status group itself (its items, look and motion): `docs/specs/titlebar-status.md`.
- Plugin views and Settings driving the collapse (needs a plugin API for a view's scroll; a follow-up if wanted).
- Collapsing the toolbar row; hiding the address bar completely; phone-only gestures.

## Facts found while reconciling (from the code, 2026-12-10)

- The thread's reader-input state lives in `packages/ui-kit-chat/src/behaviors/create-thread-virtualizer.ts:31,163-181`
  (`untouched | holding | touched | aiming-at-end | gliding-to-end`) and is not exposed. The viewport context
  (`primitives/thread/viewport-context.tsx`) exposes `isAtBottom`, `isNearTop`, `scrollToBottom`, `onNearStart`,
  `sendFromUser`, `setScroller`.
- The thread runs on TanStack Virtual (`@tanstack/solid-virtual`, virtual-core 3.19.9). The virtualizer already
  tracks `scrollOffset`, `scrollDirection` (`forward` / `backward`) and `isScrolling` (false once scrolling settles,
  after `isScrollingResetDelay` or `scrollend`), and calls `onChange` on each change. It classifies its own writes
  versus outside scrolling internally (`_classifyScrollEvent`), but that is private.
- `isNearTop` is not "at the top": it is true within 3 viewports of the start (`NEAR_START_VIEWPORTS`), the trigger
  for loading older pages. The wrapper passes on none of the virtualizer's offset, direction or settling today.
- The virtualizer also writes the scroll position itself while the reader is scrolling: size corrections of rows
  above the viewport (`scrollToFn` with `adjustments`, `:150-160`). Those are not the reader's scroll.
- The session header renders in the session layout (`routes/panel._authed.$sessionId.lazy.tsx:57`), above the
  route `Outlet`; the thread sits inside the chat route (`pane/chat-pane.tsx:622`). `PaneContextValue`
  (`app/pane-context.ts`) has no slot for the thread today.
- The connection popover (`SiteInfo`, `shell/address-bar.tsx:102`) is uncontrolled: its open state is not visible to
  the header today. The address keeps `field.naming`, `field.open`, `field.editing` and `field.sliding`.
- The status group spreads on `pointerover` / `focusin` and folds 160ms after leaving (`FOLD_DELAY_MS`); Escape on
  the document (capture) folds it first (`shell/status-group.tsx`).
- `docs/agents/testing.md` forbids geometry reads in tests, except the maintainer-approved launcher motion journeys.
- vitest 5.1's `userEvent` has no wheel; native wheel input is CDP `Input.dispatchMouseEvent` with
  `type: 'mouseWheel'` (FIR-128 names `dispatchMouseWheelEvent`, which does not exist). Prior art for CDP input:
  `packages/frontend-defaults/test/utils/launcher-place.ts:82-93`.

## Decisions (Omri, 2026-12-10)

Answers to the open questions, in his words where he gave words.

18. **The strip is 24px, its content scaled** ("24px, scaled"): everything in the bar shrinks together in step with the
    collapse; the text style never changes. It reclaims 16px.
19. **The pencil and the settings toggle fade and keep their space** ("Fade, keep space"), so the centred page never
    slides sideways; they stay reachable by Tab.
20. **A pointer resting on the status group when the bar turns full spreads it then** ("Spread then").
21. **Focus leaving shrinks the bar back** ("Shrink back"), after the same pause as leaving a hover, to the collapse it
    had before.
22. **No collapse while the address text slides back after a blur** ("Wait for slide", the 380ms `SLIDE_BACK`).
23. **Escape does nothing new** ("Nothing new"): the group folds, then the suggestion list closes, then the address is
    left (title bar decision 26); the bar then acts as on any focus out. With the list open, the second Escape leaves
    the address and closes the panel, as today ("sure", the question from #1509).
24. **No jump: a spike first** ("Spike first"). Task 0 measures writing the scroll position during a wheel (Chromium
    and Firefox, mouse wheel and trackpad momentum, with videos) before Omri picks between correcting the scroll
    position and laying the bar over the thread.
25. **Like Safari, no "top"** ("please like safari, it starts when you scroll up a bit, it doesn't matter the scroll
    position"): scrolling up a little opens the bar wherever you are; there is no separate top-of-thread trigger.
26. **The thread exposes the virtualizer's state** ("Yes, expose state"): the viewport context gains the reader's
    scroll offset, direction and scrolling flag, taken from TanStack Virtual and counted only while the reader scrolls
    (the wrapper's reader input, not its own writes). Plain reactive state next to `isAtBottom`; the header works the
    distance out from the offset. No events, no event bus, no new dependency, nothing new computed. (Omri asked "why
    do we need event bus" and "aren't we use virtualizer?": we don't, and we do.)
27. **The journey may read element boxes** ("Allow it"): positions only, no CSS reads, like the launcher journeys.

## Open questions for Omri (not decided)

Both wait for a mockup: "I cant answer any of this, I need to see a mockup" (2026-12-10).

1. **The status group in the strip.** Recommendation: it shrinks with the bar, stays stacked, and can't spread or
   show a card until the bar is full again (decision 8).
2. **Timings.** Recommendation: hover intent 150ms (FIR-128); the shrink-back pause 160ms, the status group's fold
   pause; the snap 340ms `POWER3_OUT`, the address slide's open motion.
