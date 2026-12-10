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
3. **The full bar comes back** when you scroll up (even a little), reach the top of the thread, reach the bottom (the
   newest message), click the strip, hover the strip (after about a 150ms intent delay), or move keyboard focus into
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
- `isNearTop` is not "at the top": it is true within 3 viewports of the start (`NEAR_START_VIEWPORTS`), the trigger
  for loading older pages. There is no exact at-top edge, no scroll delta and no "scroll settled" signal today.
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

## Open questions for Omri (not decided)

Each has a recommendation; none is decided until Omri answers.

1. **Strip size.** The full bar is 40px (`h-10`). What height is the strip, and how does its content shrink?
   Recommendation: a 24px strip, the bar's content scaled as one (transform, centred) in step with the collapse, so
   the centring math (decision 23) and the text style never change mid-scroll. That reclaims 16px.
2. **Hidden controls keep their place?** If the pencil and settings toggle leave the layout, the address re-centres
   each frame as they shrink. Recommendation: they keep their space and fade with the collapse (opacity, still
   focusable), so the centred page never moves sideways while you scroll.
3. **The status group at strip size.** Recommendation: scaled with the rest of the bar (question 1), folded, no card,
   and not spreadable until the bar is full (decision 8).
4. **A pointer already resting on the group when the bar turns full.** No new `pointerover` fires, so today it would
   stay folded until the pointer moves. Recommendation: spread it when the bar turns full if the pointer is over it.
5. **Focus leaving.** FIR-128 says what leaving a hover does, not what focus leaving does. Recommendation: like hover,
   shrink back after the same pause to the collapse it had before.
6. **The address mid-slide.** Decision 10 covers the address while focused. After blur, the text slides back for
   380ms (`SLIDE_BACK`). Recommendation: no collapse until that slide ends.
7. **Escape.** FIR-128 gives Escape no role. Recommendation: Escape keeps the current order (the group folds, then the
   suggestion list closes, then the address is left, title bar decision 26); the bar then follows decision 9 / 5
   like any focus out. Today, with the suggestion list open, the second Escape leaves the address and also closes
   the panel (same on main, measured in Firefox on #1509); whether it should is the separate question from #1509.
8. **"The top of the thread."** Older pages load in as you near the start, so the top moves. Recommendation: the
   thread's own top (scroll offset within the end threshold of 0), exposed as a new `isAtTop`, not `isNearTop`.
9. **New signals in ui-kit-chat.** FIR-128 says ui-kit-chat only exposes what the thread already computes, but an
   exact top, a reader scroll delta and a settle signal are new. Recommendation: allow them: the thread reports the
   reader's scroll deltas (its own writes, row-size corrections included, never counted), `isAtTop`, and a settle
   taken from the native `scrollend` event (which waits for momentum). The reader's scroll comes as events: the thread
   owns the listeners and clears them on its own cleanup. How it holds them is a choice for Omri: a new dependency in
   ui-kit-chat (`@solid-primitives/event-bus`, not in the pnpm catalog today) or a listener Set owned by the thread.
   Recommendation: the Set, no new dependency in a ui-kit package.
10. **No jump: how.** FIR-128 leaves it to the implementer; per the 2026-12-09 rule my choices come to you first.
    Recommendation: compensate the scroll offset. The header's height change is given back to the thread as its own
    write (not a reader scroll), so while the bar collapses the content moves exactly with the wheel, as in Safari.
    Laying the bar over the thread instead would make the thread and every plugin view reserve the bar's height.
    Risk: a script writing the scroll position during a wheel can cancel Chromium's smooth-wheel animation and a
    trackpad's momentum (Firefox too), so scrolling could stutter or stop. A small spike measures it first (both
    browsers, mouse wheel and trackpad momentum), so the choice is made with evidence.
11. **Timings.** Recommendation: hover intent 150ms (FIR-128); the shrink-back pause 160ms, the status group's fold
    pause, so the header has one timing; the snap 340ms `POWER3_OUT`, the address slide's open motion.
12. **The geometry exception for the journey.** The test must read the bar's height and a message's top (decision
    17), which `docs/agents/testing.md` forbids outside the launcher journeys. Recommendation: approve the same
    exception for this one journey (element boxes only, no CSS reads).
