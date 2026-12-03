# RCA: docs playground "A first session" — the reader never sees the run

Investigation only. No product code changed, no commits. Checkout: `ba45c336b8` (main, detached).
Evidence (screenshots, logs, the Playwright probes): `.agent-report-evidence/`.
Measured headless Chromium 1440×900 (Playwright 1.64.1) on **live** `https://conciv.dev/docs/playground` and the
**dev** site (`vite dev` on port 3011, playground shell built with `vite.playground-shell.config.ts`; port 3001 was
already held by another worktree's dev server, so it was left alone). Live and dev behave the same (details below).

## TL;DR

1. **The panel the reader sees is the hidden spare widget, not the widget that runs the script.** The playground
   iframe double-buffers two complete conciv widgets. It "hides" the spare with `visibility: hidden` on the spare's
   host, but the open panel inside it has the UnoCSS class `visible` (`visibility: visible`). A descendant's
   `visibility: visible` overrides an ancestor's `hidden`, so the spare's panel paints. The spare comes later in DOM
   order, so it paints **over** the playing widget. Its panel is the empty "How can I help you today?" state. The
   "Starting the panel…" text is something else: an outer-document placeholder that sits under the iframe all the
   time, so reading it says nothing about the panel.
2. **The 4.5 s from in-view to PLAYING is the iframe booting, all of it after the frame comes into view:** outer
   hydration plus a 600 ms mount dwell, then the iframe document, then the ~45-chunk Solid shell, then the lazy
   drive chunk, the engine stream and an animation settle. The second demo's iframe and the outer docs widget boot
   at the same moment and compete for the main thread. Throttled ×2 I measured 2.8–4.4 s; unthrottled 2.7–3.4 s;
   when the frame was preloaded, ~1 s. PLAYING is also not the first thing the reader sees: the prompt shows about
   1.1 s later (one `pace.beat`). In evlog the first thing shows at 200 ms.
3. **The hold is a 3800 ms `setTimeout` armed when the script reports `ended`** (`TAIL_HOLD`,
   `playground-runs.ts:5`). Then it resets by swapping to the spare widget. Measured 3.8 s (DONE→PLAYING), which
   matches the ~3.9 s reported. The spare is (re)booted at the moment of `ended`, so because of (1) it covers the
   final state **for the whole hold**: the reader holds on an empty panel. evlog's `useTimedSequence` is one virtual
   clock: events at fixed offsets, a hold that is just the time between the last event and `totalDuration`, and a
   reset that is a state reset, not a remount.

---

## 1. Why the panel looks stuck ("Starting the panel…" / empty state) while the engine runs

### What is actually on screen

Probe `probe.mjs` polls the header and stats every 500 ms, and reads the text of each widget's shadow root inside
the iframe.

Live, first loop (`live.log`):

```
+1.2  hdr=Playing | Turn 1/2      tools 0/2
+3.4  hdr=Playing | Turn 1/2      tools 1/2   host[0] text: "❯What is on this page? … Read the text main"
+7.2  hdr=Playing | Turn 2/2
+12.5 hdr=Done                     tools 2/2, page changes 1, Count is 5
+16.3 hdr=Playing | Turn 1/2      (loop 2)
```

Screenshots of the figure at the same moments:

- `live-08.png` (+3.4 s, Playing, TOOLS CALLED 1/2): the panel shows **"How can I help you today?"**.
- `live-28.png` (+11 s, DONE, Count is 5): the panel shows **"How can I help you today?"**.
- `live-40.png` (+20 s, loop 2 Playing): the panel **does** show the question, the trace and the streaming answer.
- Dev: `dev-16.png` (loop 1, Turn 2/2, empty panel) and `dev-40.png` (loop 2, run visible). Same behaviour.

So the engine and the playing widget work, and the run is drawn, but behind another widget. Loop 1 is covered from
start to finish. Loop 2 can be seen until DONE. The hold is covered again.

### The two widgets in the iframe

`apps/site/src/playground/frame-widgets.ts`:

- `boot()` (`:61–92`) creates a host, calls `showHost(host, false)` (`:64`) and **appends** it to the container
  (`:65`). Each host gets a full `mountPlayground` → `startPlayground` (its own fake engine and its own `ConcivApp`).
- `showHost` (`:38–43`) hides with `host.style.visibility = 'hidden'`, `inert` and `aria-hidden`.
- The first widget's ready (`:116–122`) shows it, reports `ready`, and **immediately `bootSpare()`** (`:121`).
- `onProgress` with `progress.ended` calls `bootSpare()` again (`:79`), so a new spare boots at DONE in every loop.
  The `reset` swap (`:99–114`) shows the spare and disposes the old one, and then nothing boots another spare
  until the next `ended`. That is why loop 2 can be seen while it plays.

`hosts.mjs`, run in the frame (live and dev give the same result):

```
host[0]: style=""                    inert=false
host[1]: style="visibility: hidden;" inert=true   but 158 descendants compute visibility: visible
```

`rule.mjs` shows the chain on the spare:

```
SECTION#conciv-chat-panel  vis=visible      <- class "… pointer-events-auto visible trans-pop-in …"
DIV                        vis=hidden
DIV.light                  vis=hidden
DIV                        vis=hidden
matching rule: .visible { visibility: visible; }
```

The class comes from `packages/frontend-defaults/src/shell/panel-placement.ts:11-12`:
`PANEL_OPEN = 'pointer-events-auto visible trans-pop-in …'`. It pairs with
`PANEL_CLOSING = '… invisible trans-pop-out …'` for the close transition (`trans-pop-in` animates
`visibility_0s`, `packages/uno-preset/src/motion.ts:70`), so it is correct for the widget's own needs. Per CSS,
`visibility` is inherited but a descendant can set it back to `visible`. So `visibility: hidden` on an ancestor is
not a way to hide a subtree you do not own.

Both hosts are `absolute inset-0 [contain:layout]` in the same container, and the panel is `fixed inset-0` (a sheet)
inside each. Same stacking, so the later host (the spare) paints over the current one.

**Proof of cause** (`cause.mjs`, live): during loop 1 Playing, `cause-before.png` shows the empty panel. Setting
`display: none` on the host with `visibility: hidden` alone gives `cause-after.png`: the panel shows the question,
the trace and "Responding…" at once. Nothing else changed.

**Origin.** The `visible` class on the open panel goes back to `da1c92b566` (#145). The double-buffered spare and its
`visibility: hidden` came with `6074dc1087` (#1258, 2026-11-29). The regression is the spare's way of hiding.

### Why a probe reads "Starting the panel…" the whole time

`apps/site/src/components/playground.tsx:71–77` always renders a static copy of the panes in the **outer** document,
`aria-hidden` and `inert`, with `panel={<p>Starting the panel…</p>}` (`:76`). The iframe is placed over it
(`:79–92`) and fades from `opacity-0` to `opacity-100` when ready. That placeholder is never removed, and the iframe's
document is not reachable through the outer page's shadow roots. Any outer-document text read therefore says
"Starting the panel…" the whole time, whatever the iframe shows. That reading is a measurement artifact. The
screenshot shows the real defect: the spare's empty state.

### Proposed fix (no code)

- **Hide the spare with something a descendant cannot override.** `opacity: 0` on the spare host is the platform's
  way: opacity applies to the whole composited group, and no descendant can undo it. It keeps layout and animations
  running, so the spare still boots, `settled(root)` still resolves, and `ready` still means ready. Keep `inert` and
  `aria-hidden`, which already block input and hide it from the a11y tree. In the site this is the UnoCSS `opacity-0`
  class on the host in `showHost`, in place of the inline `visibility`. Also stack the current host above the spare,
  or insert the spare before the current one, so DOM order can never cover the run again.
- The widget's `visible` on the open panel should stay. It is correct for the widget's own open and close
  transition. The site must not depend on inherited `visibility` through someone else's subtree.
- Better: question the double buffer itself. A reset could ask the same widget for a fresh session (the drive
  already clicks UI; the shell's own "new session" or a new fake-engine session) instead of keeping a second
  `ConcivApp` running. That removes the spare, its boot work at every DONE, and this class of bug. Only worth it if
  the swap is not there for a visual reason; the site author should decide.
- Drop the outer "Starting the panel…" placeholder once `state.frame?.ready` is set, so the outer DOM stops
  claiming something that is not true (it misled this measurement).
- Add a guard to the site's playground e2e: after PLAYING plus one beat, the panel shows the scripted prompt as a
  `getByRole`/text that can be seen (today nothing checks that the reader can see the run).

---

## 2. Why ~4.5 s between in-view and PLAYING

PLAYING is set only when the iframe reports `{ready: true}`
(`playground-runs.ts` `ready` → `start` → `set({started: true})`, `:180-186`, `:154-161`). The iframe reports ready
only after the whole shell has booted. `timing.mjs` logs requests, frame navigations and the `postMessage` reports
on a cold load, scrolled straight into view (live, unthrottled):

```
+0.00 in view (Ready)
+0.26 outer page fetches /playground-shell/start-playground.js   (the outer docs widget, mount-docs-demo.ts)
+1.25 iframe request /playground/vite-react/intro/first-session  (and ask-about-page at the same moment)
+1.94 iframe document committed
+2.04 iframe imports start-playground.js, then ~45 chunks in one wave (+2.14), a second wave (+2.29/+2.39)
+2.61 lazy drive chunk (loadDrive, start-playground.ts:45) - engine.ready needs driveStarted
+3.15 {ready:true} from first-session
+3.16 status Playing
```

Repeats: 2.66 s unthrottled. With CPU throttled ×2: **2.79 s and 4.39 s**. The 4.39 s run (≈ the reported 4.5 s)
spent 1.7 s between the first-session iframe request and its commit, because the second demo's iframe and the outer
docs widget were booting at the same moment. Dev unthrottled: 3.43 s. Preloaded (page left idle 2 s first, as in
`probe.mjs`): +0.9 to +1.2 s.

Where the time goes, in order:

1. **Outer hydration plus the mount dwell.** `observe` is a React ref on `DemoFrame`, so nothing runs before
   hydration. Then `near` sets `MOUNT_DWELL = 600` (`playground-runs.ts:13`, `:341`), then a Web Lock request for
   one of two slots (`takeFrameSlot`, `:38-61`). The iframe is not even requested until ~1.25 s.
2. **The iframe is a full TanStack Start document:** SSR HTML, route chunks, React hydration of the panes and the
   demo app (`routes/playground.$page.$.tsx`).
3. **The shell:** a dynamic import of `/playground-shell/start-playground.js` (`shell-api.ts:loadPlayground`) and
   then its chunk graph. The drive plugin is a lazy `windowEntry` (`start-playground.ts:44-53`) that loads only
   once the app is rendered, one more round trip.
4. **The gates before ready:** `engine.ready = driveStarted && first event.subscribe event` (`play-script.ts`
   `ready`, `sharedEvents`), then `settled(root)` waits for every finite animation in the shadow root, including the
   panel's 200–240 ms pop-in (`start-playground.ts:93-100`, `:133-138`).
5. **Contention:** `FRAME_SLOTS` has 2 entries, so the next demo's iframe (ask-about-page) boots alongside. The outer
   docs page also mounts its own playground-shell widget (`lib/mount-docs-demo.ts`, `live-widget.tsx:12`). Each
   iframe boots a **spare** `ConcivApp` right after ready (`frame-widgets.ts:121`). That spare does not delay ready,
   but it is a second widget boot on the main thread during the run's first second.
6. **After PLAYING** the reader still waits: `playTurn` runs `await pace.beat(signal)` (`BEAT_MS = 1100`,
   `pace.ts:51`) before typing the prompt. Measured: the prompt shows ~1.0 s after PLAYING (live +1.2 → +2.2).

### Proposed fix (no code)

- **Preload earlier and only once.** The near margin already exists. Start the dwell from a larger `rootMargin`, or
  mount on idle (`requestIdleCallback`) for the first demo on the page, so the boot happens before the reader
  arrives. Then "in view" only flips a ready frame to playing (measured ~1 s or less when preloaded). Count PLAYING
  from in-view, not from boot.
- **Do not boot the spare eagerly** (`frame-widgets.ts:121`): with the fix in §1 the spare is only needed at reset.
  Booting it at `ended` (as `:79` already does) is enough. One widget per iframe during the first run halves the
  boot work in the most visible second.
- **Cut the waterfall:** load the drive plugin eagerly in the shell instead of as a lazy `windowEntry`
  (`loadDrive`), since every playground needs it, and modulepreload the shell entry from the iframe route's head.
- **First visible event:** fire the first scripted step at ~200 ms after PLAYING (as evlog does) instead of a full
  1100 ms beat. That is a script/pace choice, not a timer to add.
- Two-slot contention and the outer docs widget are working as designed. Note that on `/docs/playground` they make
  the first frame's boot share the CPU three ways.

---

## 3. Where the hold and the loop come from, compared with evlog's `useTimedSequence`

### conciv playground

- End: `play-script.ts` `playTurns` reports `ended: true` after the last turn's run finishes (`waitFor(finished.at(-1))`).
- Hold: `playground-runs.ts` `progressed` (`:189-198`) stops the clock and arms the hold. `runHold` (`:162-166`) does
  `setTimeout(resetRun, hold.remaining)` with `TAIL_HOLD = 3800` (`:5`). Paused/hidden/typing pause it
  (`pauseHold`, `followHold`).
- Reset: `resetRun` (`:157-161`) posts `reset`. `frame-widgets.ts` `reset` (`:99-114`) awaits the spare's `ready`,
  resets the page, shows the spare, disposes the old widget, and reports `ready` again. The outer `ready` starts at
  once (Playing). The hold the reader gets is therefore 3800 ms **plus** however long the spare takes to be ready
  (already booted at `ended`, so ≈ 0 here). Measured DONE→PLAYING: 3.8 s live (12.5 → 16.3) and 3.7 s dev.
- In this build the hold shows the spare's empty panel, not the final state (§1, `live-28.png`), so the hold does
  not do its job.

### evlog (`_ref/evlog/apps/docs/app/composables/useTimedSequence.ts`)

- One rAF virtual clock (`elapsed`) per demo. `events: {at, run}[]` fire as `elapsed` crosses `at`. Demos start their
  first event at 200 ms.
- The hold is not a separate timer: it is `totalDuration` minus the last event's `at` (1.8–4.5 s across the evlog
  demos). At `totalDuration`, `onReset()` resets the consumer's state, `elapsed = 0`, and the same events replay.
  There is no remount and nothing to boot.
- Pause, resume and restart act on that one clock. Reduced motion fires every event at once and does not tick.
- The site already has a React port: `apps/site/src/lib/use-timed-sequence.ts` (`createSequence({at, total, loop})`,
  `startInView`), used by the other demo frames. The playground does not use it.

### The difference that matters

The evlog model holds **the final state that is already on screen** and resets state in place. The playground's
timing is event-driven (the real engine stream, `pace.beat` 1100 ms, the tokens-per-second stream), which fits an
engine-driven demo. But its loop resets by swapping in a second widget, and that swap is what (a) costs a whole
second boot, and (b) through the visibility leak, puts the spare in front of the final state.

### Proposed fix (no code)

- Keep event-driven timing for the run itself: the engine stream is the content, and fixed offsets would fight it.
  Model the **tail** the evlog way: hold = a fixed tail after the final event, during which nothing new is mounted
  or shown. Then a reset that restores the initial state in place (the page via `resetPage`, the panel via a new
  session in the same widget) and plays again. If the double buffer stays, the spare must not be visible or able to
  paint before the swap (§1 fix), and it should boot during the hold rather than in the first run.
- First event offset: ~200 ms after the frame is in view and ready, as evlog, not one full beat later.
- With the §1 fix, the 3.8 s hold shows "Count is 5" plus the final answer, which is the evlog behaviour.

---

## Live compared with dev

They do not differ in behaviour. Both: the loop-1 panel is covered by the empty spare, loop 2 can be seen until
DONE, the hold shows the empty spare, and the hold is ~3.7–3.8 s. Both report `host[1] visibility: hidden` with a
`visible` panel inside. Startup is slower on dev (3.4 s unthrottled compared with 2.7–3.2 s on live), as expected
for unbundled dev modules. No console errors in either. The only warnings are `'Mod+.'` / ``'Mod+`'`` "already
registered", from two widgets in one iframe registering the same hotkeys: more evidence that two `ConcivApp`
instances share the frame.
