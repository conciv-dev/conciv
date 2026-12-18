# A one-row Safari header that folds to the page name while you read (CONCIV-128)

Status: decided by Omri, 2026-12-09 and 2026-12-10, by trying a prototype in the real widget (uncommitted, on
`feat/address-strip`, served on :3461). The prototype's code is thrown away: none of it is kept or copied; the build
starts from main and this spec. This file holds only his decisions; none is open. It replaces the earlier two-row "24px scaled strip" spec (old decisions 1, 6, 7, 18,
19 and 24 are superseded, as noted below).

## Problem Statement

The session header takes two full rows at the top of the panel: a browser toolbar, then the address bar with the
connection dot, the status group, the centred address, a pencil and a settings toggle. Reading back through a long
chat, above all in a docked drawer about 400px tall, that header keeps a large slice of the height, yet it is what you
need least while reading. The first try (the address bar scaled down to a 24px strip) gained almost nothing and
"looks nothing like Safari". The header also crams too many buttons, which overflow in a narrow panel, has three
different tooltip looks, and its traffic lights are hard to hit because the header around them is a drag handle.

## Solution

The header becomes one row, laid out like Safari: traffic lights and Back on the left, the address bar in the centre
(connection dot, status group when there is room, the page name, reload), New session and the session list on the
right, both sides the same width so the bar sits in the middle. Everything in the row scales smoothly with the
panel's width; nothing jumps at a breakpoint.

The header lies over the top of the chat thread. When you scroll the chat down yourself, the header folds in step
with your scroll until only a thin line with the page name is left; the chat content never moves under you. Scrolling
up a little, reaching the newest message, hovering, clicking or tabbing into the line brings the full row back with
a spring. Session actions that used to crowd the bar (rename, settings, panel position, the status items as rows)
move into the connection dot's card.

## User Stories

1. As a reader of a long chat, I want the header to fold away while I scroll down, so that I get the panel's height
   for the conversation.
2. As a reader, I want the fold to follow my scroll 1:1, so that it feels attached to my hand rather than animated
   at me.
3. As a reader, I want the chat content to stay exactly where my scroll puts it while the header folds, so that I
   never lose my place.
4. As a reader, I want the folded header to keep the page name readable at full text size, so that I always know
   which page this chat is about.
5. As a reader, I want a clear edge under the folded line, with the chat fading out under it, so that the line does
   not blur into the text scrolling beneath.
6. As a reader, I want scrolling up even a little to bring the full header back, wherever I am in the thread, so
   that it behaves like Safari.
7. As a reader, I want the full header back when I reach the newest message, so that the controls are there when the
   conversation is current.
8. As a reader, I want a half-done fold to finish on its own when I stop scrolling, so that the header never rests
   halfway.
9. As a reader with a mouse wheel in Chromium, I want quick wheel ticks to fold the header evenly, so that it does
   not reopen between ticks.
10. As a pointer user, I want hovering the folded line to open the full header after a short intent delay, so that a
    passing pointer does not flicker it.
11. As a pointer user, I want the header to fold back after I leave it, so that hovering is a peek, not a mode.
12. As a pointer user, I want clicking the folded line to keep the header open until I next scroll down, so that I can
    use it without it running away.
13. As a keyboard user, I want tabbing into the folded header to open it fully, so that every control is visible
    while it has focus.
14. As a keyboard user, I want the header to fold back after focus leaves, so that it acts like a hover.
15. As a screen reader or agent user, I want the folded header to keep its names and controls, so that folding is only
    visual.
16. As a user, I want the header to stay open while I edit the address, rename the session, or have a card or menu
    from it open, so that it never folds out from under what I am doing.
17. As a user, I want only my own scrolling to fold the header, so that a streaming reply, the Latest button or a send
    never changes it.
18. As a user, I want older pages loading at the top of the thread not to count as my scroll, so that the header does
    not fold by itself.
19. As a user, I want the header full in plugin views and Settings, and after switching sessions, so that only the chat
    thread drives the fold.
20. As a user who prefers reduced motion, I want the snap and the reopen to be instant, so that nothing springs at me;
    following my scroll stays.
21. As a user, I want the header in one row like Safari (lights and Back left, address centre, New session and the
    session list right), so that it takes one row instead of two.
22. As a user, I want both sides of the address bar the same width, so that the bar and the page name sit in the
    middle of the panel.
23. As a user of a wide panel, I want the address bar to stop growing at a comfortable width and stay centred, so that
    it does not stretch across a huge drawer.
24. As a user of a narrow panel, I want the whole row (height, bar, text, buttons, gaps) to scale down smoothly, so that
    everything fits at 360px.
25. As a user resizing the panel, I want no jumps at any width, so that nothing pops in, snaps sideways or changes
    size suddenly.
26. As a user, I want the status group in the address bar when the panel is wide enough, sliding in as it widens, so
    that warnings show at a glance without crowding a narrow bar.
27. As a user of a narrow panel, I want the status items as rows in the connection dot's card when the bar has no room
    for them, so that I still reach them.
28. As a user, I want a warning never to disappear without a way to reach it, so that folding the header hides nothing
    for good.
29. As a user, I want the page name centred in the bar, sliding gradually toward the start when it runs out of room,
    so that a long name truncates calmly instead of snapping.
30. As a user, I want to rename the session from a "Rename session" row in the dot's card, so that the bar has no
    pencil competing with the name.
31. As a user, I want Settings and Panel position as rows in the dot's card, so that the bar keeps only dot, name and
    reload.
32. As a user, I want reload inside the address bar, smaller than the toolbar icons, and stop in its place while a run
    works, so that it reads as part of the address like Safari's.
33. As a user, I want every icon in the row sized from the line it sits in, so that icons scale with the text and none
    is a pixel off its neighbours.
34. As a pointer user, I want the traffic lights to be easy to hit, with a hit area larger than the dot, so that I do
    not grab the header by mistake.
35. As a user, I want the header to stay the panel's drag handle, folded or full, so that I can still move the panel by
    it.
36. As a user docking the panel to a side, I want it never narrower than the floating panel's minimum, so that the
    header row always fits.
37. As a user, I want resizing or docking the panel to keep the header's fold, unless it brings me to the end of the
    thread, so that layout changes do not fight my reading.
38. As a maintainer, I want the header built as a compound component with Storybook stories, so that it can be seen
    and tested in isolation.

## Implementation Decisions

Layout (Omri, 2026-12-10, replaces old decisions 1, 6 and 19)

1. **One row, Safari's layout.** Left side: the traffic lights, then Back. Centre: the address bar. Right side: New
   session, then the session list menu. The two sides take the same width (the wider side's), the slack at the outer
   edges, so the bar is centred. The separate toolbar row is gone.
2. **The address bar holds the connection dot, the status group (when there is room), the page name and reload**
   (stop in its place while a run works). The pencil and the settings toggle leave the bar.
3. **The connection dot's card** holds, top to bottom: a "Rename session" row (it starts the bar's existing rename
   field), the status items as rows (icon, label, tone; activating one runs it) only while the bar has no room for
   the full status group (header narrower than 440px; Omri, 2026-12-10), Settings, Panel position (when the panel
   can move), then the engine information it shows today.
4. **The status group stays exactly as CONCIV-129 built it** (stacked icons, spreading on hover, its cards, the glide);
   nothing replaces it. **It shows in the bar only when the header is wide enough,** and appears continuously: its width
   ramps from nothing to full over header widths 400px to 440px, clipped and faded, never a display toggle.
5. **The bar stops growing at 680px wide and stays centred.**
6. **Fluid sizing from the header's width** (container query units on the header), every value continuous:
   - header height about 57px at a 500px panel down to 44px at 360px;
   - bar height 30px to 40px, bar text 12px to 14px;
   - toolbar buttons 24px to 32px, toolbar icons 16px to 20px;
   - reload and the bar's status icons 14px to 16px, the status dot half a line;
   - edge and gap spacing optically even (icon padding excluded from the visible gap).
     Measured in the prototype: no value moves more than 3px for a 2px change of panel width, 340px to 560px.
7. **Icons take their size from their text** (the preset's `1em` icon rule), never a fixed size class.
8. **The page name sits centred and clamps to the field:** its position is the centred position, clamped between
   the field's start and the field's end minus the name's width, so it slides rather than snapping to the start.
9. **The traffic lights stay 14px dots with a 24px hit area** around each; the dots' visible spacing is unchanged.
10. **A side dock is at least 22.5rem wide**, the floating panel's minimum; a top or bottom dock keeps its 12rem
    minimum height.

Fold (Omri, 2026-12-10, replaces old decisions 6, 7, 18 and 24)

11. **The header lies over the thread.** It is opaque, above the thread, and takes no layout height of its own; the
    thread's top padding is the header's full height plus the usual gap. Writing the scroll position to absorb the
    fold is ruled out ("awful" when tried by hand).
12. **The fold clips the header from the bottom, 1:1 with the reader's travel,** from full height down to a 30px line.
    The bar rises and centres in the line; its background fades out.
13. **The folded line shows only the page name, at full text size** (no scaling: the scaled text was "small and
    unreadable"). Every other item, the status group included ("same as the poc"), fades out over the first half of
    the fold and stops taking pointer input; all of it returns with the full header.
14. **The folded line has a 1px edge** in the line colour, and **the thread fades out under it over 20px**.
15. **Motion uses the existing motion tokens only** (Omri, 2026-12-10; no new tokens, no kit change). Opening and
    finishing a fold are an interruptible CSS transition on the slow duration (300ms) with the expo ease; the
    prototype's JS spring goes. The hover intent delay is the existing show delay (300ms). The fold-back pause
    (160ms) and the settle grace (100ms) are named constants of the fold machine.
16. **Settling.** When the reader's scrolling stops, a short grace starts; a new step cancels it. When it runs out, an
    unfinished fold finishes in the reader's last direction, like Safari: last step down folds, last step up opens
    (Omri, 2026-12-10; replaces old decision 2's "nearer" rule). The grace exists because Chromium fires `scrollend` after
    each discrete wheel tick while Firefox fires one at the end of a smooth scroll.
17. **Each step of travel:** any step up opens; a step down while something holds the header open does nothing;
    otherwise the fold grows by the step divided by the fold's reach (full height minus the line), clamped to 0..1.
    A step clears a pending settle and any click pin.

Kept from the 2026-12-09 decisions (still in force)

18. **Reopens on** a step up of any size (no top-of-thread trigger, old decision 25), reaching the newest message, a
    hover after an intent delay, a click (kept open until the next step down), and focus moving in (old decision 3).
    Only a click counts: a press that becomes a drag of the panel leaves the fold as it is (Omri, 2026-12-10).
19. **Only the reader's scrolling counts** (old decision 4): the thread following a stream, the Latest glide and a send
    landing at the end leave the fold alone; reaching the end that way still opens it.
20. **Only the chat thread drives the fold** (old decision 5). Plugin views, Settings, a session change and a thread
    that can't scroll show the full header.
21. **Never folds while** the address is focused or its suggestion list open, a rename runs, a card or menu anchored to
    the header is open, or the address text slides back after a blur (old decisions 10 and 22).
22. **Leaving** a hover- or focus-opened header folds it back after a short pause, to the fold it had before, unless a
    step up or an end opened it meanwhile (old decisions 9 and 21).
23. **Reduced motion:** the snap and the reopen are instant; following the scroll stays (old decision 12).
24. **The header stays the drag handle,** folded or full; resizing or docking keeps the fold unless it lands the reader
    at an end (old decision 13).
25. **Escape does nothing new** (old decision 23).
26. **One owner** (old decision 14): the session header owns the fold, as a pure transition `(state, event) => state`
    with timers outside it, holding the fold amount (0 to 1) and what holds it open.

The thread's reader scroll (Omri decision 26, as built in the prototype)

27. **The chat thread exposes the reader's scroll** next to `isAtBottom` in its viewport context, handed up to the
    session header through the pane context. Travel is measured from the scroller's position; each write the thread
    makes itself (landing, gliding, size corrections) moves only the last known position at the moment it writes, so
    it never counts as travel. Steps count only while the reader's input owns the scroll. Settling comes from the
    native `scrollend`. It carries the total travel, the last direction (forward, backward or none yet) and whether
    the reader is scrolling.

Structure

28. **Designed properly, not ported from the prototype** (Omri, 2026-12-10): the prototype proved the UX with hacks;
    the build designs it fresh.
29. **All logic lives in machines.** The fold is a state machine with named states, events and guards (following
    the reader, settling, peeking on hover, held by focus or an open popup, pinned by a click), its timers (intent,
    pause, grace, spring) run as the machine's effects, never as loose timeouts in components. The machine is the
    one owner of decision 26; components only send events and read state.
30. **Compound components, composition over props.** The header is built from parts composed as children (the
    root, the two sides, the lights, Back, the address bar and its parts, the dot card and its rows, the right-side
    actions), each part reading what it needs from context; no configuration props, no element slots passed as
    props, no runtime DOM queries to find another part.
31. **Layout by CSS, not measurement.** Equal sides, the centred bar, its maximum width and the fluid sizes come
    from layout and container-relative sizing, never from reading widths at runtime and writing inline styles.
32. **The header stays in frontend-defaults** and is a compound component like the rest of the widget's parts,
    with a Storybook story per state. No kit gains a part for it; ui-kit-chat changes only to expose the
    reader's scroll; ui-kit-system does not change.
33. **Every colour, size, radius, motion and spacing value uses the design tokens now on main** (CONCIV-122, merged in
    #1503: the closed colour set with antfu's class names), through UnoCSS classes. The prototype predates that
    merge and used the old `--chat-*` names; none of its values carry over. Where the preset cannot express a fluid
    value, the plan proposes how before any code.

## Testing Decisions

- **Seam: Storybook play functions** on the header's stories (Omri, 2026-12-10), run by the Storybook Vitest project.
  The header is composed with a real thread holding a seeded long chat beneath it; no mocks.
- **Only user behaviour is tested**: roles, labels, text and real input (wheel, hover, click, keyboard), asserting what
  a person sees (full header versus folded line, which controls are reachable, the content not jumping). No test of
  the transition function, the spring or the CSS.
- Stories cover at least: full at a wide and a narrow width; folded; opened by hover; opened by focus; the dot's card
  open; a long page name; the status group present and absent.
- One journey per play function where steps follow each other: open full; wheel down part way (folds in step); stop
  (finishes); wheel up a little (full); wheel to the folded line, hover (full after the delay), leave (folded); Tab
  in (full while focused); click (full until the next wheel down); wheel to the newest message (full); rename from the
  dot's card.
- Prior art: play functions with `within`, `userEvent` and `expect` in the ui-kit-chat-tools stories (the bash card's
  tooltip and expand stories); frontend-defaults already ships stories for the status bar and strips.
- Element boxes may be read for the "content does not jump" check (old decision 27); no computed-style reads.

## Out of Scope

- **One tooltip for the whole widget** (today three: each button's own tooltip, the composer's gliding group label,
  and the truncated-text shared label). Its own spec under CONCIV-130, after this header lands; the header uses
  whichever tooltip exists until then.
- Plugin views and Settings driving the fold.
- Folding on a phone-style bottom bar.
- The status group's own items, look and motion (`docs/specs/titlebar-status.md`).

## Further Notes

- Prototype findings: headless Firefox renders text sharp through `backdrop-filter`, so glass behind the folded line
  cannot be judged headless (the line is opaque). The repo's thin UnoCSS preset does not generate bracket `clamp()`
  sizes, so the prototype set fluid values as inline styles; the real build must not.
- The dock tests that look for the header's old buttons (Minimize, Panel position) change with this header.

## Decided 2026-12-10 (answers to the prototype's open questions)

34. **The session load error is a core status item** with the error tone and a Retry action, shown by the status
    group like any other item (and as a card row when the bar has no room). The toolbar alert and its layout shift
    are gone; removing that shift is why this work started.
35. **No narrow fallback.** Side docks stop at 22.5rem and the floating panel is never narrower; a phone sheet
    narrower than 360px uses the same row at its smallest sizes, the fluid minimums reaching down to 320px. No
    bottom bar.
