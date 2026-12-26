# No unexplained memory growth

The bar: a host page that mounts the widget, uses it and unmounts it returns to its baseline, and a widget
that stays mounted for minutes does not grow. Both halves, measured, with a test that fails when either
stops being true.

This spec collects what is measured, not what is believed. Every line is MEASURED (a number and the command
that produced it), READ (a `path:line`) or labelled HYPOTHESIS. Claims from earlier issues are carried here
only after they have been re-derived against today's `main`.

## The measurement protocol

Chromium, vitest browser mode, CDP through `cdp()` from `vitest/browser`:

- `HeapProfiler.collectGarbage` three times, 150 ms apart. Two calls with one 200 ms wait is not enough: the
  same never-mounted variant measured +1848 KB per cycle under two and -74 KB under three. A heap figure
  under ~2 MB taken with two collections is settling noise, not retention.
- `Memory.getDOMCounters` for `documents`, `nodes`, `jsEventListeners`; `Runtime.getHeapUsage` for
  `usedSize`.
- Three warm-up cycles, measure, N more cycles, measure again, report the per-cycle delta. Absolute counts
  prove nothing; growth that scales with N is the finding.
- Every run carries a control variant with the same iteration count and no widget, measured in the same run.
- Nothing is located with `expect.element(...)` inside a measurement: the matcher retains every element it
  matched.
- Nothing resolves a locator inside a measured cycle. A resolved `expect.element(...)` retains about 25 DOM
  nodes, 18 listeners and ~730 KB per cycle on its own, measured against a locator-free control, and no
  product fix clears it. Drive the widget through its public event handle and wait by hand-querying the
  shadow root for a truthy element; `userEvent` and locators belong after the last measurement.
- A mount is awaited before it is unmounted. `mountConciv` returns before the widget exists: the real work
  happens inside `import('./mount-impl.js').then(...)`, guarded by an abort signal
  (`packages/app/src/mount.ts:57-70`), so `unmount()` called in the same tick aborts the mount and the cycle
  measures a widget that never existed.

## Measured on main (13f8122280)

Per cycle, 16 cycles after 3 warm-up, three collections 150 ms apart:

| cycle                                                              | nodes | listeners | heap    |
| ------------------------------------------------------------------ | ----- | --------- | ------- |
| no widget at all (control)                                         | 0     | 0         | +1 KB   |
| settled mount + unmount, fake engine, panel never opened           | 22.5  | 16.9      | ~800 KB |
| settled mount + unmount, unreachable `apiBase`, panel never opened | 18.4  | 16.6      | ~600 KB |
| mount + open panel + type a draft + unmount                        | 476   | 164       | ~4 MB   |

So the leak has two parts: what a bare mount holds, and the roughly 385 nodes and 147 listeners that opening
the panel adds on top.

Also reproduced on every cycle of the typing variant, from the widget's own log:

```
InvalidStateError: Failed to execute 'transaction' on 'IDBDatabase': The database connection is closing.
```

A draft write reaches the store after its close has committed. Whether the user's last draft is lost is
being settled.

## What the leaked listeners and nodes are

Measured by patching `EventTarget.prototype.add/removeEventListener`, holding each registration as a
`WeakRef` and reporting, after three collections, the registrations whose target is still alive. It accounts
for 20 retained registrations per bare cycle and 166 per open-panel cycle, within noise of the CDP counters.

- No page-level listener survives a cycle, at any depth. Per cycle the widget adds 11 `document
  visibilitychange`, 3 `document keydown` and one each of keyup, keypress, pointerup, pointercancel,
  dragstart, focusin, focusout, pointerdown, click and load, and removes every one of them. No `scroll`,
  `pagehide` or `pageshow` is ever added: the router is created with `scrollRestoration: false`
  (`frontend-defaults/src/router.tsx:82`) and only then updated to a function. The CONCIV-144 item that says
  every router installs page-level scroll handlers is **refuted on main**.
- The survivors are element-level listeners on detached panel nodes (`div pointerleave`, `button
  focusin/focusout`, `a focus/blur`), plus per cycle one `AbortSignal abort` from `tab-claim.ts:49`, one from
  `startWidgetLog`, and the draft store's `IDBOpenDBRequest` handlers.
- Nothing is left in the document: after 11 cycles `[data-conciv-root]` is 0 and `document.body` has one
  child. The ~407 nodes are one detached subtree held by JS, not nodes left in the page.
- Locators are not the cause. The same cycle with an `expect.element(...)` added reports the same 407 nodes
  and 164 listeners, so the CONCIV-91 caution about matchers retaining elements does not apply outside the
  measurement window itself.

## Open investigations

Five lanes, read-only, each reporting to `~/.claude/inbox/leaks/`:

- `panelopen`: what the open panel retains — retainer chains from a heap snapshot, and the listener
  breakdown by registering script.
- `drafts`: the closing-connection write, blob URLs never revoked after unmount, and what an IndexedDB open
  per operation costs on the save path.
- `audit144`: every open item of CONCIV-144, CONCIV-143 and CONCIV-203 re-derived against main, confirmed or
  refuted with evidence.
- `deps`: per-library attribution of the bare-mount part, the two entries in `patches/`, upstream state.
- `mounted`: growth while the widget stays mounted — idle, streamed turns, session switches, panel toggles,
  navigation, long-thread scroll.

## What opening the panel retains: a query that re-arms its own collection after it is destroyed

Opening the panel adds 404 of the 407 detached nodes and all 164 listeners per cycle, and all of it is held
by TanStack Query `Query` objects whose 300 s `gcTime` timer is armed again after the cache was cleared.

- `packages/frontend-defaults/src/app/query-provider.tsx:16` clears the cache on cleanup.
- `packages/client/dist/index.js:3968` removes a query by `query.destroy()` then deleting it from the cache;
  `:2048` destroys by clearing the gc timeout and then cancelling the in-flight fetch.
- `packages/client/dist/index.js:2380` is `Query#fetch`'s `finally { this.scheduleGc() }`. The cancelled
  fetch settles a microtask later and arms a fresh 300 s timer on a query no cache holds. No later `clear()`
  can reach it, because `getAll()` no longer lists it — which is why clearing twice changes nothing.
- `:1992` shows the timer's handler only removes from the cache, so the memory is released when it fires:
  the retention is bounded by `gcTime`, not permanent. For a page that loops demos for minutes, five minutes
  of retention per cycle is the whole problem.

Evidence, per cycle unless stated:

- Exactly five surviving timers, delay 300000 ms, stack `Query.scheduleGc <- TimeoutManager.setTimeout`.
  Nothing else survives: no interval, no animation frame.
- A 251 MB heap snapshot after 9 open cycles retains exactly nine of each of `QueryCache`,
  `meta.harnesses`, `registry.catalog`, `meta.project`, `sessions.search`, `sessions.list`, `logs.level`,
  `conciv engine-version`, `meta.hubAgents` and `settings.changes` — and only ONE `QueryClient`. The client
  is collected; its cache is not. 92,274 heap objects and 4.44 MB retained per cycle.
- 2289 of the detached nodes are dominated by blink's DOMTimer table: every path to them runs through a
  pending timer.
- Six `scheduleGc` calls land after `client.clear()` per cycle, all for live queries.
- Two interventions each collapse the leak to 3 nodes and 0 listeners per cycle: clamping the five-minute
  timers to 10 ms, and clearing the cache only once in-flight fetches have settled. Clearing twice does not.

Fix shape, product side: `query-provider.tsx` cancels every query on cleanup and clears the cache once those
cancellations settle. Measured as a prototype: 407/164 to 3/0 per cycle.

Library side: the `finally { this.scheduleGc() }` arms collection on a destroyed, unreferenced query, where
no cache can ever clear it. Whether that is carried as a patch or left to upstream is being settled.

Not explained by this: the launcher-only 24 nodes and 18 listeners per cycle, which clamping the query
timers does not change. That is the remaining unmount-path leak.

## Which library holds it, and what upstream already knows

- The package is `@tanstack/query-core@5.107.1`, bundled into `@conciv/client`, and **the defect is already
  filed upstream**: TanStack/query#12561, open since 2026-11-08, naming our exact version — "removed cache
  entries retain or recreate garbage-collection timers after `clear()`", because an in-flight fetch's
  cancellation runs its `finally` block and schedules collection again. One comment on it: "I'll work on this".
- A snapshot of five bare cycles (151 MB, 859,893 nodes) puts every retained `Query` (28), `QueryObserver`
  (29), `MutationObserver` (12), `QueryCache` (4), `MutationCache` (4) and `Router` (4) on a shortest root
  path through `blink::DOMTimerCoordinator -> DOMTimer -> ScheduledAction`; 80,529 nodes and 4.94 MB of self
  size sit on such paths, about 1 MB per cycle.
- The retained queries, read out of the snapshot by `queryHash`, are five live (`settings.changes` project
  and global, `logs.level`, `meta.hubAgents`, `tabs.acting`) and two plain (`conciv engine-version`,
  `meta.project`). Live queries are the ones in flight when the widget unmounts, so they are precisely the
  ones whose cancellation re-arms the timer.
- Our own code already knows the remedy at exactly one site:
  `frontend-defaults/src/data/forget-deleted-sessions.ts:35` sets `gcTime: 0` on `sessions.changes`, and
  `src/data/README.md:26` explains why. Eight other live-query sites lack it.

### Refuted, with the evidence

- **The router is a victim, not a cause.** In isolation, eight instances each of a `QueryClient` (mounted,
  unmounted, cleared; cleared only; with a fetched query), `createMemoryHistory`, a destroyed
  `createBrowserHistory`, a router with `scrollRestoration: false`, a router updated to a scroll function and
  a router created inside a disposed Solid root all leave **zero** survivors. `window`, `document`, `body`
  and `documentElement` grow zero listeners of any type per cycle. TanStack/router#8775 cannot be our cause:
  `setupScrollRestoration` runs once at construction and only installs listeners when the option is truthy
  then, which at `router.tsx:79` it is not. TanStack/router PR #8908, which added `disposeRouter`, is closed
  unmerged and no such function exists in 1.171.39 — the old plan to bump and call it has nothing to call and
  needs nothing to call. TanStack/router#9053 is React-only.
- **The engine transport is clean.** Retention is identical with and without an engine; the ten `WebSocket`
  heap nodes are the constructor, not instances, and no `EngineConnection` survives.
- **zag/Ark hold nothing**: every module-level cache in `@zag-js/dom-query@1.47.0` is a `WeakMap` keyed by the
  element; the one plain `Map` is function-local.
- **Devtools, streamdown and stick-to-bottom are not in the widget at all.** `@tanstack/solid-devtools` is not
  installed; the router devtools are a peer of the opt-in tanstack plugin and a dependency of the React site;
  the npm `streamdown` and `use-stick-to-bottom` are not installed.
- **CONCIV-91's "clearing alone leaves 5-minute GC timers, so `gcTime: 0` is needed everywhere" is wrong as
  stated.** A `QueryClient` that only gets `clear()` is fully collectable, including after a completed fetch.
  The timers survive only for queries that were _in flight_ when `clear()` cancelled them. The remedy is
  therefore narrow.
- Both patches we carry are unrelated to memory and both still needed:
  `@tanstack__solid-query@5.107.1` makes cached data resolve its resource synchronously (TanStack/query#11230,
  still open), and `react-grab@0.2.0` fixes hit-testing beside a heading's text (no newer release exists).

### The fix, in order

1. **Live and streamed queries leave no timer.** One place: a `@orpc/tanstack-query` router-utils plugin in
   `packages/client/src/index.ts`'s `makeRouterUtils`, merging `gcTime: 0` into `liveOptions` and
   `streamedOptions` for every procedure, which covers all eight live-query sites at once and lets
   `forget-deleted-sessions.ts` drop its hand-written copy. Live queries reopen on mount, so dropping the
   entry at zero observers costs nothing.
2. **The three non-live survivors** (`conciv engine-version`, `meta.project` twice) get the same treatment at
   their call sites, or `QueryProvider` drops its cache rather than only clearing it. Not a global
   `gcTime: 0`: with `staleTime: Infinity` that changes pane behaviour, and `drafts-provider.tsx:61,82`
   deliberately sets `gcTime: Infinity`.
3. **A query-core patch only if 1 and 2 leave a residue.** Upstream says a fix with regression cases is
   prepared; we would carry it the way we carry the solid-query patch and drop it on the release that
   includes #12561.

## One leak, and a measuring instrument that holds 25 nodes of its own

This was contested for a while — one probe said clamping the timers left the bare mount's 24 nodes and 18
listeners untouched, another said the clamp took it to zero — and the answer is that both were measuring
something real. Six cells, one run, everything else identical, 3 warm cycles then 8, three collections 150 ms
apart, reproduced twice:

| variant                    | nodes | listeners | heap    | 300 s timers alive per cycle |
| -------------------------- | ----- | --------- | ------- | ---------------------------- |
| no widget (control)        | 0     | 0         | 1 KB    | 0                            |
| locator, clamp off         | 25    | 18        | 1043 KB | 5                            |
| poll, clamp off            | 28    | 18        | 780 KB  | 5                            |
| locator, clamp on          | 25    | 18        | 762 KB  | 0                            |
| one locator step, clamp on | 25    | 18        | 727 KB  | 0                            |
| poll, clamp on             | -2.4  | -2.25     | -70 KB  | 0                            |

- **The product leaks at the bare-mount depth, and it is the same gc-timer defect.** With the clamp off the
  two instruments agree (25 against 28 nodes, 18 listeners both); with the clamp on, the locator-free variant
  goes to the control's noise. There is no second retainer. Confirmed independently by arming the timers over
  11 cycles and then clearing exactly those 55 timers, which released 264 nodes, 180 listeners and 7259 KB —
  24.0 nodes and 16.4 listeners per cycle, the accumulated residue to the node.
- **A resolved locator retains about 25 nodes, 18 listeners and ~730 KB per cycle, and no product fix can
  clear it.** The two holds overlap rather than add — locator with the clamp off is 25, not 50, because the
  locator holds the same launcher subtree the timer holds — which is exactly why the clamped run read 24/18
  and looked like a second leak. One `expect.element(...)` step is enough; the floor is per cycle, not per
  step. The effect is measured; that it is the step trace specifically is not.
- Refuted along the way, each by intervention rather than by a path: the adopted global stylesheet (clearing
  `adoptedStyleSheets` on 22 surviving roots freed nothing — Blink does not retain a tree scope through a
  constructed sheet), every listener closure (nulling element-level and then page-level registrations freed
  nothing; the 18 surviving listeners are victims), the unaborted-`AbortController` lead (every surviving
  controller reports ABORTED, so every provider cleanup ran; the one OPEN is router-core's `preflight`, which
  the retained router holds rather than the other way round), and live observers.

**Consequence for the gate, and it is not optional:** a cycle that resolves any locator has a floor of 25
nodes / 18 listeners / ~730 KB that is independent of the product, so a per-cycle-delta assertion over such a
cycle can never reach zero and any tolerance wide enough to pass would be wider than the leak it guards. The
gate drives the panel through the public `PANEL_EVENT` handle, waits by hand-querying the shadow root for a
truthy element, and keeps every locator and every `userEvent` call outside the measured window — the draft
read-back goes in a final cycle after the last measurement.

The open depth, measured the same way, closes the last question. Driven entirely through the public
`PANEL_EVENT` handle, readiness hand-queried in the shadow root, two runs:

| variant                           | nodes  | listeners | heap           | 300 s timers per cycle |
| --------------------------------- | ------ | --------- | -------------- | ---------------------- |
| no widget (control)               | 0      | 0         | 1.2 KB         | 0                      |
| open, hand-polled, clamp off      | 410.63 | 164       | 4433 / 4152 KB | 5                      |
| open, hand-polled, clamp on       | 1      | 0         | 76 / 74 KB     | 0                      |
| open, `expect.element`, clamp off | 408    | 164       | 3602 KB        | 5                      |
| open, `expect.element`, clamp on  | 408    | 163.88    | 3523 KB        | 0                      |

- **Clamped and locator-free, the open depth is approximately zero** — 1 node, 0 listeners, ~75 KB against a
  control of 0/0/1.2. Nothing at the open depth is unattributed, and the fix's acceptance criterion is sound.
- **The open-depth locator floor is 408 nodes / 164 listeners / ~3.5 MB**, sixteen times the launcher depth's
  25/18, because the matched subtree is the whole panel rather than one button. Clamped and located, the open
  depth still reads 408/164: the instrument retains essentially the entire leak it is measuring.
- That is the instability, quantified: a located open cycle reports whatever its last match retained, anywhere
  between 0 and ~408, which is where the 3/0 and the 104/41 both came from. Nothing about the product changed
  between those runs.

So the whole investigation reduces to **one product defect and one instrument artefact**: query-core's
`Query#fetch`'s `finally { this.scheduleGc() }` explains both depths, five timers per cycle at each, and
firing them releases everything at both; and any measured cycle that resolves a locator carries a floor of
25/18 at the launcher depth and 408/164 at the open depth that no fix can clear.

## The clamp run, as originally measured

One run with the timer census and the clamp in the same patched `setTimeout`, so a clamp that failed to
apply would show up as surviving timers (3 warm cycles then 4):

```
launcher, clamp on  : nodes 24, listeners 18, heapKB 775, 300 s timers alive 0    per cycle
launcher, clamp off : nodes 24, listeners 18, heapKB 659, 300 s timers alive 8.75 per cycle
open,     clamp on  : nodes 3,  listeners 0,  heapKB 283, 300 s timers alive 0    per cycle
```

The clamp reaches the timers at both depths, and the settled-mount 24 nodes and 18 listeners do not move
while the same clamp takes the open depth to 3 and 0. So the query timers are the open-panel leak and only
that, and the bare mount's 24/18/~700 KB is a **second, unexplained retainer**.

A shortest root path through `DOMTimerCoordinator -> DOMTimer -> ScheduledAction` is not evidence of
retention: `ScheduledAction` links on to `ScriptStateProtectingContext -> ScriptStateImpl ->
V8PerContextData -> Modulator`, the whole module graph of the realm, so nearly every object in the page has a
short path through some pending timer. Attribution needs a dominator tree or an intervention. Two lanes hit
this artefact, one of them twice.

The retention from the timers is **bounded at `gcTime`**: firing them releases everything, and `:1761` is a
plain 300 s `setTimeout`. It accumulates only when the widget is remounted faster than five minutes — which
is exactly what a looping playground does.

## The amplifier: query options capture the component scope

The retainer walk from a detached panel root to the nearest `Query`, the same for every sample:

```
Query -> options -> getNextPageParam closure -> Context (search) -> Context (content)
      -> combobox content <div> -> detached ShadowRoot -> detached panel root
```

`composer/session-selector.tsx:143` stores `getNextPageParam` on the query; `:253` declares `let content`,
`:334` assigns the element to it, and both live in the same `SessionSelector` scope as `search`, so V8 gives
them one `Context` and the query's option closure transitively holds the panel. With the timer orphan fixed
this capture is harmless — the query dies with the cache — but it is why _one_ surviving query costs a whole
panel rather than its own data. Worth hardening separately, not urgent.

## What grows while the widget stays mounted

One mount, never unmounted, three collections before every reading, a control (panel open, nothing done) in
the same file. Values are deltas from the first sample, sampled every ten iterations:

```
routes   nodes [0,0,0,0,0,0]  listeners [0,30,60,90,120,150]  heapKB [0,965,1646,2489,2935,3339]   60 visits
sessions nodes [0,0,0,0,0,0]  listeners [0,0,0,0,0,0]         heapKB [0,457,842,1208,1477,1779]    60 switches
idle     nodes [0,0,0,0,0,0]  listeners [0,0,0,0,0,0]         heapKB [0,0,6,14,6,6]                120 s
resize   nodes [0,0,0,0]      listeners [0,0,0,0]             heapKB [0,149,265,304]               40 cycles
```

**One retainer explains almost all of it: a Solid store keyed by per-mount tooltip ids.**

- `ui-kit-system/src/tooltip.tsx:63` mints `tooltip-member-${createUniqueId()}` per `Tooltip.Root` mount;
  `Content` (`:152`) reads `provider.layer(member.key)`, i.e. `parts.layers[key]` on the store created for the
  life of the panel (`tooltip-provider.tsx:115`, `:122`). **Reading a key a Solid store does not have creates
  a data node that nothing ever removes**, and `enterLayer`'s cleanup writes `undefined` (`:325-327`), which
  keeps the key.
- Measured in isolation, no product code: 50 unique keys read from a bare `solid-js/store`, every reader
  disposed, gives `{"whileAlive":50,"afterDispose":50,"ownKeys":0}` — alive, and invisible to the app.
- Measured in the widget, by grouped retainer path, per iteration: **+44 nodes a settings visit, +81.75 a
  scroll sweep of a long thread, +26.75 an agent turn**, with no plateau. At ~100 bytes a node it is a count
  leak rather than a byte leak, but it is unbounded in a mounted session and it grows with the most ordinary
  thing a reader does. `readLayerKeys` only ever returns two keys, so the store never needed per-member keys.
- `@solid-primitives/map`'s `ReactiveMap`, used for `machine.members`, is not affected: `leave` deletes the
  key (`tooltip-machine.ts:359`).

**Still without an owner: three JS event listeners a settings visit**, linear to 60 visits, DOM nodes exactly
flat. What is retained is named — the settings screen's zag switch and radio controls, detached and still
alive (`span[data-scope=switch][data-part=control]`, `input[role=switch]`,
`input[data-ownedby=radio-group…][name=colorScheme]`) — but who holds them is not. `detachedness` is 0 for all
of them, so a detached-node walk returns nothing, and a shortest-path walk is the instrument that misled two
lanes. The next instrument is `Runtime.queryObjects` on `HTMLInputElement.prototype`, pinned to the tester
iframe's `contextId`, with a control that proves the census can see an element the test itself holds.

Clean or plateauing, each measured against a control in the same run: idle for 120 s (+6 KB against a +1 KB
control, 0 nodes, 0 listeners); panel open and close while mounted (0/0, ~16 KB a cycle); agent turns (+295
nodes a turn for ten turns, then exactly 0 — the virtualiser caps the thread's DOM); scrolling a long thread
(0 nodes, 0 listeners, front-loaded by paging, ~40 KB a sweep at the tail, all of it the tooltip store);
keyboard resize (0 nodes, 0 listeners, a decaying 221/58/43 KB per 20 cycles). A session switch holds ~36 KB
with nodes and listeners flat.

**CONCIV-125 is refuted as a DOM leak**: switching among 3 and among 10 sessions both plateau after the second
switch and stay flat for 22 more (nodes `[0,2464,5368,5368,…]` and `[0,2895,2902,2902,…]`). Only a heap slope
remains, part of it the tooltip store.

Two probe artefacts worth keeping, both self-refuted by the lane that made them: keying listener registrations
by the listener function alone blames `ui-kit-chat/src/behaviors/create-reader-input.ts` for a per-cycle
`document pointerup`, because `release` is registered for both `pointerup` and `pointercancel` — key by
target, type and function, and that site is clean. And **a heap snapshot taken without an explicit GC first is
worthless**: the same class diff read +9643 `Object` a route visit against a measured 67 KB, and +1803 with
three collections before each snapshot. Any snapshot number in this investigation not preceded by GC is void.

## The drafts store loses the user's last keystrokes

Not a memory leak — typing adds 66 nodes, 0 listeners and ~600 KB per cycle, and that figure still contains
the composer's own editor state, so the drafts path holds none of the 164 listeners. It is a correctness
defect, and the worst one found:

- **An ordinary unmount after typing loses the tail of the draft in 17 to 50 % of cycles**: one run kept 12 of
  41 typed characters, another 16 of 41, a third lost 4 of 6 cycles. About 4.5 `InvalidStateError: ... The
  database connection is closing.` are logged per cycle. Exactly one write lands 1 to 26 ms after the unmount
  and nothing after it, so whether the user loses text is whether that write happened to carry the final
  content.
- Why: Solid disposes children before an owner's own cleanups (`solid-js/dist/solid.js:996-1002`), so the
  pane's `persistStore` cleanup runs before `DraftsProvider`'s. It flushes the final value
  (`frontend-app-api/src/persistence/persist.ts:122-129`) through `pane/draft-storage.ts:374-381`, whose
  `writeDocument` (`:302-306`) and `keep` chain (`:892-902`) reach `drafts.setDocument` only in a later
  microtask — and `setDocument` is the only thing `track()` records in `pending`
  (`runtime/persistence/drafts.ts:533-541`). So `close()` (`:610-618`) sees an empty `pending`, `settled()`
  resolves at once, `db.close()` wins, and every queued write throws at `database.transaction(...)` (`:497`).
  The control confirms it: with the widget alive the store keeps up with everything typed.
- **CONCIV-91's open check is answered: an IndexedDB open per operation costs 0.03 ms** (mean of 200, worst
  0.2 ms); a whole save goes 0.08 to 0.11 ms and a burst of twenty takes 2 ms either way. Cost is not a reason
  to prefer a flag. The one caveat is that the startup garbage sweep (`drafts.ts:476-492`) must not run per
  operation: it is the store's first operation, with everything else waiting on it.
- **`dispose()` never clears the text caches.** `chunks` and `chunkIds` (`drafts.ts:62-66`) hold up to 64
  entries of up to 64 KB each and are cleared only by `clear()` — up to about 4 MB of draft text for as long
  as the store is reachable. One line each.
- **A disposed store hands back a revoked blob URL.** `blobUrl` mints the URL and dispatches
  `blob.materialized` (`:143-147`); after dispose that revokes it synchronously and stores no slot
  (`drafts-machine.ts:188-190`), yet the dead URL is returned. `readLocalFile` then fetches it and the
  attachment is dropped as "could not read an attachment from the local draft". READ, not yet watched happen.
- **Every mount opens a new session**, so each typed-then-abandoned draft stays under a key no later mount
  reads; rows are reclaimed only by `forgetGoneDrafts` asking the engine whether a session is hidden. Not page
  memory — unbounded disk if sessions are never hidden.
- **A pasted image never reaches the blob store at all** (`storedBlobs: 0` before and after unmount): bytes
  enter only via `keepDraftImage` on a returned message, so a restored draft silently drops the attachment.
  A separate defect, worth its own look.
- Refuted: the store does not block another tab's version upgrade after 12 cycles; the silent truncation is
  not `lockedOut` refusing the write (`locked` is only `revoked` or `untrusted`, and at unmount the status is
  `undefined`); and `Runtime.queryObjects` counts of `IDBDatabase`/`Blob` are worthless here — the test runs
  in an iframe, and even pinned to its own context a connection the test holds open counts zero, so the
  control fails.

## The residue, and what actually grows

Two different things at the bare-mount depth, and conflating them would waste a fix:

- **A constant residue of about one widget's graph.** 11 cycles leave 10 routers; 330 s later 1; 660 s later
  still 1. It does not scale with cycles, so a host that mounts once and a host that mounts all day both keep
  one. As memory it is not worth a fix. The caveat is behavioural, not size: the retainer is a live window
  listener whose closure still reaches a dead widget's `ShadowRoot` and its launcher placement machine, so a
  stale widget stays reachable by a window event. Whether that does anything observable is unmeasured.
- **Per-cycle growth that does not stop**: +1.75 `ShadowRoot`, +9.6 `AbortController`, +6.4 `AbortSignal`,
  +0.9 native `MutationObserver`, +24 nodes and +18 listeners every cycle, with the query timers clamped. A
  whole shadow root per cycle is why the node count is 24 and not 3. This is the remaining leak, and the
  listener ledger constrains its shape: no window or document listener survives a cycle, so a per-cycle
  window registration is ruled out; the survivors are element-level listeners on the detached subtree plus,
  per cycle, an `AbortSignal abort` from `tab-claim.ts:49`, one from `startWidgetLog`, and the draft store's
  `IDBOpenDBRequest` handlers. An `AbortController` that is never aborted keeps its abort listeners and their
  closures reachable from the controller itself.

## Why the fix is cancel-then-clear and not `gcTime: 0`

- `dist/index.js:1770` `updateGcTime` keeps `Math.max(this.gcTime || 0, newGcTime ?? 3e5)`, so one observer
  of a key without `gcTime: 0` brings the five-minute timer back. Two keys are observed from two places each
  (`logs.level` from `settings/create-preferences.ts:136` and `plugins/insights/src/logs-section.tsx:148`;
  `meta.harnesses` from `composer/session-model-prompt.tsx:85` and `data/harness-meta.ts:26`).
- `refetchOnMount: 'always'` is set nowhere in this repo — only `@orpc/tanstack-query`'s
  `StreamQuerySSRUtilsPlugin` sets it, and nothing installs that plugin. So "a live query's cache entry is
  free to drop because the stream reopens on mount" was an assumption, never measured.
- The re-arm happens inside `Query#fetch`'s `finally` when the retryer settles
  (`dist/index.js:2375-2381`), after the cancellation's rejection propagates, so a fix must await the
  cancellation promises themselves rather than a microtask after `cancelQueries()` resolves.
- Upstream will not save us: TanStack/query#12561 is open, and three pull requests for it are closed unmerged
  (#12562, #12664, #12680 — the last closed by the maintainer as "not worth the added complexity"). The
  product fix is the fix, not a stopgap.

## What else the audit settled

Every open item of CONCIV-144, CONCIV-143 and CONCIV-203 was re-derived against `13f8122280`.

Fixed on main, with evidence, so nobody chases them again: the invalid engine address (reports
`widget.MOUNT_FAILED` and leaves nothing mounted), the page-level scroll handlers (never installed, and no
page-level listener of any kind survives a cycle), boot login after unmount (`login-provider.tsx:51-55`
checks the signal before the exchange and before `requestTrust`), the late New Session reply (nothing calls a
session-create mutation any more; "New session" is a plain navigation), the early-unmount test (now asserts
the host element stays empty), and **CONCIV-143 in full** — `frontend-app-api/src/plugin/render.tsx:52-66`
already renders every plugin subtree in its own root and disposes it from a guarded `onCleanup`, which is the
`PluginBoundary` the issue asked for.

**CONCIV-203 is located, and its own hypothesis is wrong.** Both warnings come from
`shell/status-group.tsx:181-184`: `scheduleFold()` calls `makeTimer`, and `@solid-primitives/timer` registers
`onCleanup(clear)` inside it, but `scheduleFold` is called from the DOM handlers at `:228` (`on:pointerout`)
and `:232` (`on:focusout`), where there is no owner. Nothing in `login-provider.tsx` is involved; the login
journey only triggers it through the focus trap. The consequence is also smaller than assumed: `cancelFold`
still gets the clear function, so what leaks is one pending 160 ms timeout at unmount, which then runs
`turn(false)` against a disposed component — one shot, not the life of the page.

Confirmed and now owned by a fix lane: the cancelled tab claim that still writes the stored id, a failed claim
that leaves a blank widget and an unhandled rejection, the draft sweep and the draft mutation that continue
after unmount, the queued draft save that never settles, the in-flight route load that outlives the router
view, and a throwing cleanup stranding the earlier cleanups of its own keyed run.

**A defect found while refuting one of those items, and bigger than the item was:** `crypto.randomUUID()`
exists only in a secure context, so on a page served over plain http on a LAN address — a developer opening
their dev server from a phone — it is `undefined`. Two different failures follow, depending on the host:

- A host that passes no `id` hits it in the **first statement** of `mountConciv`
  (`packages/app/src/mount.ts:54`, `WidgetId.safeParse(init.id ?? \`widget_${crypto.randomUUID()}\`)`). Because
  the API is absent rather than throwing, that raises a `TypeError` synchronously into the host page's own
  call. Loud, and nothing to do with tab claims.
- A host that does pass an `id` skips that line and lands on the claim instead
  (`tab-claim.ts:73`, and the same call on the no-claim path at `browser-tab-provider.tsx:44`). Measured with
  the call replaced by a throwing function: no launcher, the `[data-conciv-root]` child left on the host
  element, and an unhandled rejection that reaches nobody — no `widget.MOUNT_FAILED`, no setup error, no log
  line.

The audit's suggested remedy — an error branch on the tab provider's resource — cannot help either host,
because its fallback is `createBrowserTabId()` (`packages/types/src/chat-types.ts:93-95`), which makes the
same call.

The repo already carries the guard pattern and it cannot be copied as it stands:
`ui-kit-chat/src/primitives/attachment/attachment-adapter.ts:44-47` tests
`typeof crypto !== 'undefined' && 'randomUUID' in crypto` and falls back to
`attachment-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`, which is neither a uuid nor
uuid-shaped and would fail both `BrowserTabId`'s and `WidgetId`'s regex. The precedent is the test, not the
replacement.

So the fix is a shared helper, not one function: one v4-shaped uuid built from `crypto.getRandomValues`, which
exists in every context, used by `createBrowserTabId` and by `mount.ts:54`, with `attachmentId` able to drop
its weaker fallback onto it. That is `@conciv/types` **and** `@conciv/app`, both published, and a behaviour
change rather than a teardown fix, so it is not in this branch. It is also **unmeasured against a real
insecure-context page**; nobody has loaded the widget over `http://<lan-ip>` to watch either failure happen.

The whole browser-side surface, now swept: `mount.ts:54`, `chat-types.ts:94`,
`attachment-adapter.ts:45` (already guarded, weakly), and four plugin lines —
`plugins/recorder/src/panel-view.tsx:31,59`, `plugins/recorder/src/plugin-experimental.tsx:158` and
`plugins/ios/src/client.tsx:119`, all of which import Solid and the frontend plugin API. Ruled out:
`packages/logs-query/src/client-event.ts:42`, imported only by the engine's rpc, its own tests and a fake, so
it runs where `randomUUID` always exists; the recorder's `recordings.ts`, `video.ts` and `capture-control.ts`,
which are its engine part; and `frontend-test-utils/src/render-test-app.tsx:38`, test-only. The four plugin ids
are not branded or regex-checked, so a plain fallback would satisfy them — they want the shared helper only so
the codebase has one answer, not because they need a uuid shape.

So the real cost is `@conciv/types`, `@conciv/app` and two plugin packages, which is a bigger task than "one
function", and it is still unmeasured against a real insecure-context page.

**Linear refused the issue for this (the workspace is at its free issue limit), so this is its only record.**

Confirmed but outside this spec's subject, to be filed rather than fixed here: `id: null` is accepted and
treated as a named widget with a per-mount random id (`mount.ts:54` uses `??`, `mount-impl.tsx:83` keys off
`=== undefined`), an explicit `apiBase: ''` with a plugin enters servers mode (`mount-impl.tsx:56` uses a
falsy check), console fallback log lines carry no widget or tab stamp (stamping happens only when an RPC batch
is formatted), a failed final history write is silent in the `closed` state, and two tests that prove less
than they claim (the lock unit test never aborts a pending claim; the log stamp test would pass with two
widgets' stamps swapped).

## What the fix is, measured

`app/query-provider.tsx`'s cleanup is now
`void client.cancelQueries(undefined, {silent: true}).then(() => client.clear())`. Why that exact shape:
`QueryClient#cancelQueries` is `Promise.all(findAll(...).map((query) => query.cancel(...)))`
(`dist/index.js:4402`), `Query#cancel` returns `this.#retryer.promise.then(noop).catch(noop)` (`:2037`), and
`Query#fetch`'s `finally { this.scheduleGc() }` runs on a continuation of that same retryer promise,
registered before ours — so by the time our `.then` fires the timer has been armed, and `clear()` destroys
the query and clears it (`:2048`). `{silent: true}` is what `destroy()` itself passes. No `gcTime` anywhere.

Same probe, same run shape, only that line reverted for the comparison, locator-free, 3 warm cycles then 10:

| cleanup            | nodes/cycle | listeners/cycle | heap/cycle | live 300 s timers |
| ------------------ | ----------- | --------------- | ---------- | ----------------- |
| `client.clear()`   | 471         | 157             | 3947 KB    | 65 over 13 cycles |
| cancel, then clear | 48          | 16              | 905 KB     | **0**             |

Three cleanup shapes were measured and rejected, which is worth keeping so nobody retries them: cancel-then-
clear on every cache event (471 to 142 nodes, 2 timers, still racy); the same looping while
`client.isFetching() > 0` (no better than no fix — a live query is always fetching, so the loop never
reaches the clear); and clearing twice without cancelling (471 to 471, which is the defect restated).

**The open-panel fix depends on a merge, not only on that line.** Before the after-unmount fixes landed, the
timer census named the re-arming caller outright: `Query.scheduleGc <- index.js:2380 <- async forgetGoneDraft
(drafts-provider.tsx:120)`. The startup sweep's `sessionGone` called `fetchQuery` per gone draft after
teardown — one per accumulated local draft, which is why the early numbers grew superlinearly with cycle
count (18 nodes a cycle over 2 cycles, 154 over 10). The sweep's unmount guard closes it; with both in place
the one-line cleanup leaves no timer at all.

## The pinned panel: zag's focus tracking captured the root

One panel a page opened stayed reachable from `window` for the life of the page — 404 nodes, 157 listeners,
~3.5 MB — whatever the host mounted or unmounted afterwards. The owner is
`@zag-js/focus-visible@1.47.0`: `setupGlobalFocusEvents(root)` registers one `beforeunload` listener per
window to tear its own tracking down, and that listener's closure captures the root it was first called with
(`dist/index.mjs:152-158`). In the widget that root is the panel's shadow root.

Named by intervention: firing that one `beforeunload` took the held roots from `[0]` to `[]` and the counters
from 776 nodes / 221 listeners to 369 / 64. A 169 MB snapshot agrees exactly — `ShadowRoot <- context root
<- Context <- closure <- V8EventListener <- RegisteredEventListener <- blink::EventTargetData <- Window`, a
window listener whose only captured variable is `root`. Still present upstream in 1.49.5, so a version bump is
not the fix.

**Fixed without a patch, because the first caller decides the root.** `setupGlobalFocusEvents(root)` returns at
once when `listenerMap.get(getWindow(root))` is already set (`dist/index.mjs:131-133`), every listener it adds
goes on `getDocument(root)` or `getWindow(root)` and never on the root itself (`:135-158`), and the exported
`trackFocusVisible(props)` calls it with `props.root` (`:217-229`). So `mount-impl.tsx` calls
`trackFocusVisible({root: document})` as the first thing a mount does and releases the handler it registered
straight away: zag's one tracker per window is then set up against the host page's document, and every zag
component the widget mounts afterwards early-returns. Measured with the patch reverted, four launcher cycles
then four open cycles, a `WeakRef` per cycle:

| cycle census                | held, no claim | held, with the claim |
| --------------------------- | -------------- | -------------------- |
| after four launcher mounts  | `[0]`          | `[]`                 |
| after four open mounts      | `[0, 4]`       | `[4]`                |
| after firing `beforeunload` | `[4]`          | `[4]`                |

Cycle 4 is the first mount in the page that opens the panel, the one-time cost this spec already accounts for;
firing `beforeunload` by hand takes the unclaimed run to exactly what the claim reads (776 nodes / 212–213
listeners against 800 / 232), so the claim and the patch close the same hold and nothing else. The claim costs
the keyboard nothing: inside the shadow root typing reads modality `keyboard` and `isFocusVisible()` true, a
pointer click reads `pointer` and false, and on the settings screen `data-focus-visible` still lands on the
switch, segment-group and radio-group parts, because the listeners sit on the page document with capture and
events out of a shadow tree are composed. A host page that already uses zag is the first caller, so the claim
is a no-op and that page never held our panel to begin with (measured: trackers 1, widget roots held `[3]`, the
last mount only). A second widget on the page is a no-op by the same early return (trackers 1, roots held
`[]`). Dropping the returned unsubscribe instead of calling it leaves one dead handler per mount in zag's
`changeHandlers`: 200 dropped cost 23 KB and 0 nodes or listeners, 200 released cost 6 KB, so it is a count
that grows without bound rather than bytes — released immediately.

**Correction: one cancelled navigation was covered, the second was not.** The claim re-registers itself on
`beforeunload`, because a navigation the reader cancels otherwise leaves zag's tracking torn down and the next root
to ask captured. But zag installs its own one-shot teardown inside `setupGlobalFocusEvents`
(`dist/index.mjs:152-158`), and it is installed _before_ our claim's listener, so the two swap places on every
cancel: on the first cancel the teardown runs first and the claim re-installs a replacement teardown **after**
itself; on the second the claim runs first, early-returns on a tracker that is still there, and the replacement
teardown then deletes it. Three dispatches with one mount's claim read `listenerMap` sizes **1, 0, 1** — found in
isolation against Node `EventTarget` stand-ins, and confirmed in the browser by the gate's own case once it
dispatched more than once: with the claim as it was, navigation 1 reads 1 and navigation 2 reads 0. Two widgets
already mounted both run before the replacement teardown and neither can re-arm it.

**The claim now stops depending on the order.** It still claims synchronously on `beforeunload`, which covers the
cancel where zag's teardown ran first, and it also claims again in a task of its own once the dispatch has run every
listener, which covers the cancel where the teardown runs after it. A navigation that is not cancelled never runs
that task, and `unmount()` cancels it. Measured in the browser, a page holding two widgets, three successive
cancelled navigations: `listenerMap` sizes **1, 1, 1**, against **1, 0** before the fix.

**And one window listener per failed mount.** `mountImpl` registered the claim as its first statement, before it
read the host's settings — and `settings.surface` is read while the platform is built, outside the `try` that
releases the claim. A settings object whose getter throws therefore reported `widget.MOUNT_FAILED`, returned no
disposer, and left one claim closure on `window` that not even `unmount()` could remove, one more per retry. The
claim is now registered after the platform is built, immediately before the `try` that undoes it, so nothing is
registered before the point at which a failure is reported and undone. Measured by cancelling a navigation after
such a mount: with the claim registered first the leaked closure re-claims and `listenerMap` reads 1; registered
last it reads 0.

The one thing the patch did that the claim needs help with: `packages/app`'s client build externalizes
`@ark-ui/*` and `@conciv/*`, so the components resolve their `@zag-js/focus-visible` at the host while an
import of ours would be inlined into `dist/mount-impl-*.js` with its own `listenerMap` — measured by reading
the built chunk, which carried the module's own copy of the map. `@zag-js/focus-visible` is therefore a
dependency of `@conciv/app` and external in the same list, verified as one `from "@zag-js/focus-visible"` and
no inlined copy in the npm build, and one inlined copy in the widget global bundle, which externalizes nothing.
Neither the gate nor any vitest run can see that distinction: both resolve everything from source, so a tidy-up
of the externals list would break the claim with every test still green.

So the build counts the copies itself: `focusTrackerCopies(environment, copies)` in `packages/app/vite.config.ts`
fails the build when an environment's chunks inline `@zag-js/focus-visible` a different number of times than it
should — none in `client`, exactly one in `widget`. Proven by deleting the external entry and building:
`[plugin conciv-focus-tracker-copies-in-client] mount-impl claims zag's focus tracking so it never captures the
panel's shadow root, which works only if it shares one @zag-js/focus-visible with the Ark components: this
bundle inlines it 1 times, not 0`.

**The gate names the root, because counting cannot see this.** `held.length <= WIDGETS_A_PAGE_MAY_KEEP` passed
with the pin and without it: three roots alive either way, `[0,15,21]` unclaimed against `[5,15,21]` claimed,
where 15 or 18 is the page's first open cycle and the third slot roves. Only index 0 — the first widget the
page ever mounted, which is by construction the first root zag can see — separates the two. The gate therefore
asserts that the roots of the first `WARMUP_CYCLES` cycles are free, and keeps the ceiling as a second signal.
Measured three runs each way: it passes 3/3 with the claim and fails 3/3 without it, reading
`the first widgets a page ever mounted, whose shadow root it still holds: of 31 mounted, the page still holds
[0,15,21]: expected [ +0 ] to deeply equal []`. A wider window cannot be asserted: index 5 was alive in one
claimed run and index 15 or 18 in every run, both legitimately.

**Correction: those three runs were filtered runs, and the assertion only works that way.** With the claim
reverted in place, `pnpm vitest run test/e2e/mount.e2e.test.ts` passes 5/5 in declaration order and the filtered
`-t` run of the same case fails on `[0,15,21]`. Earlier journeys in the file mount and open widgets before the
memory case runs, so zag pins one of _their_ roots: it predates the census, adds no measured growth and no watched
survivor. What the claim guarantees is observable only on the first widget a page ever mounts, so the census of a
case that is not first cannot see it. A journey of its own, declared before every other in the file, now mounts that
first widget, keeps a weak reference to its shadow root and asserts the page lets go of it — measured with the claim
reverted, it fails both filtered and in a full-file run, and passes both ways with the claim. The memory case keeps
the ceiling (`held.length <= WIDGETS_A_PAGE_MAY_KEEP`) and no longer claims that its own first cycles stand for that
root.

**The instrument that settled it, and every contradictory number before it:** a `WeakRef<ShadowRoot>` per
cycle, taken before `unmount()`, reported after three collections. Counters cannot tell a one-panel offset
from a slope — a batch reports `(one or two panels) / N`, which is 235 at N = 2, 47 at N = 10 and 0 when both
slots happen to be free, and every per-cycle figure in this investigation was that arithmetic. Weak
references name which cycle's panel is still alive.

Refuted along the way, each by a cut rather than a path: a fresh host element, a fresh engine per cycle,
unique widget ids, the drafts rows growing 3 to 17 while counters stayed flat, focus, the selection, all 27
surviving observers, `window.__TSR_ROUTER__`, and running the cycle with no assertion in it — every one left
the pinned root exactly where it was. The profile-wipe correlation that first looked decisive was a red
herring. And zag's `styleCache` WeakMap is **not** a retainer: a BFS that follows ephemeron edges makes every
such entry look live, while an isolated control (five elements, each with its computed style in a WeakMap,
then dropped) leaves 0 of 5 alive.

What remains after the patch is not product retention: V8's own allocation-site boilerplate keeping one
getter closure per object-literal site, an editor plugin cache on cycles that type, and vitest's input
simulator retaining what it last typed into.

**That last attribution was wrong, and the correction matters because it understates the product.** The
floor a typed cycle leaves is not the test's input simulator: it is `prosemirror-history`'s module-level
`cachedPreserveItemsPlugins` holding the **last editor's** plugins array, and through it the editor, its
host element and the panel's shadow root (named below, from four snapshots). A real host page has it too.
It is one slot, overwritten by the next editor that takes a transaction, so it does not accumulate — but it
is ours to know about rather than something a test harness invented.

## The last number, as it was read before that instrument existed

With the fix, a bare mount and unmount is 0 nodes and 0 listeners. The open-and-draft cycle looked like it
still grew — 47 nodes, 15.7 listeners and 631 KB per cycle at ten cycles while sitting at the floor at two —
deterministic to the tenth across three runs. It is **a one-time cost, not growth**, settled by three control
pairs in single runs (3 warm-ups, 10 measured open cycles, three collections 150 ms apart):

- draft typed against not typed: 96.2 nodes / 31.5 listeners against 1 / 0 — which looks like the draft;
- the same pair with the order reversed: not typed 82.4 / 31.5, typed 1 / 0 — so it is not the draft;
- host element reused against a fresh host per cycle, twice: reused 47.3 / 15.7, fresh 1 / 0, then reused
  0 / 0, fresh 0.7 / 0 — so it is not the host.

What decides the number is being the **first measured batch in the page that opens the panel**: that batch
reads ~47 nodes and ~15.7 listeners per cycle, which is 470 and 157 over ten — one panel's worth, paid once —
and every later batch of the same shape reads zero. The heap agrees: 572 KB per cycle at 3 warm-ups, 143 at
10, 115 at 20. What that one-time cost is — a lazily fetched pane chunk, the first IndexedDB creation, the
first engine subscription set — is unsettled, and the timer census is empty in all ten cells.

Consequence for the gate: nothing three times the size of the fixed leak hides under `ALLOWED_DRAFTED`,
because the thing filling it is paid once and a warm page reads about 1 node and 0 listeners a cycle. The
budget stays wide only because paying that cost in warm-ups would put the case over the 30 s
`conciv(max-test-timeout)` cap. Tightening it needs a cheaper way to pay the first open, not a smaller
number.

The gate's draft carries **no image**, which the spec originally asked for. Measured: in `packages/app` the
widget mounts into a Shadow DOM and `userEvent.paste` produces no attachment chip for `image/png` or for
`text/plain`, both of which do chip in the shell's own composer suite, which renders without a shadow root;
the image path is otherwise reachable only through a hidden file input no role query sees, and
`@testing-library/user-event` is not a dependency of `@conciv/app`. Adding a dependency to carry one step of
one gate is not worth it; the draft read-back still fails if a fix drops the user's last edit.

## The settings visit, closed

The owner of the three listeners a visit was `@tanstack/solid-form`'s `createForm`, which throws away what
`FormApi.mount()` returns (`dist/esm/createForm.js:24`, `onMount(api.mount)`), so every mounted form left
three `window` listeners — `form-devtools:request-form-state`, `-form-reset`, `-form-force-submit` — whose
handlers close over the `FormApi`, its store and its field records. The package's own siblings
(`createField`, `createFieldGroup`, `createFormGroup`) all release that cleanup, and so does the React
adapter, so it is a defect in one function. Our call site cannot fix it: a second `form.mount()` registers
three new handlers and removes only those. It is carried as `patches/@tanstack__solid-form@1.33.5.patch`,
one line in each of the three builds the package ships; 1.33.6 has the identical code.

Measured over 60 visits in one mounted widget, with a held control counted as exactly 7 both times:
before, +2.98 listeners and +184 `Object` a visit, with the census growing 60 of each of the three event
types; after, 0 listeners and an empty census.

**The `Object +8.3` a visit that survived the patch is bounded, not a leak.** Over 150 visits in blocks of 30
it reads +10.63, +6.17, then -1.5, -1.5, -1.67 a visit, and no object shape grows at all from block 3 on. The
shapes that grow during the fill are the reader's own session history reaching its cap — `StackEntry`
(`storage-history/src/stack.ts:5`, `MAX_ENTRIES = 100` at `:3`, kept by `.slice(-MAX_ENTRIES)`), the
`ParsedHistoryState` of those entries, and the persisted commands held by the test's fake engine row, which
the client rebuilds with `truncate` every 50 appends. Two pushes a visit against four to five objects a push
is the arithmetic of the first two blocks exactly.

So with the patch in place, a settings visit on a mounted widget retains **0 nodes, 0 listeners and no
growing object shape** past the fill. The earlier reading of "+8.3 a visit, flat across three blocks" was
measured entirely inside the fill phase: the right test — growth that scales with N — was applied one block
too early.

## The last hold, named: a library's module-level cache

The one panel a page keeps after a settled turn is held by **`prosemirror-history@1.5.1`'s module-level
`cachedPreserveItemsPlugins`** (`dist/index.js:336`, written by `mustPreserveItems` at `:341-352`, called on
every history transaction). It holds the **last** editor's `state.plugins` array; one of those plugins'
`spec.view` closure holds the `Editor`, its `<div class="w-full">`, and so the panel's `ShadowRoot`. It
reaches us through `@tiptap/pm` via `@conciv/ui-kit-tap`, which enables `UndoRedo` at
`rich-text-field.tsx:277`.

Retainer path, from one snapshot read as retention rather than as a path, identical in four runs:

```
ShadowRoot <= element <div class="w-full"> <= options <= editor Editor <= (scope) <= view closure
           <= spec <= [2] Plugin <= cachedPreserveItemsPlugins Array   (prosemirror-history module scope)
           <= (module scope) <= blink::Modulator <= C++ Persistent roots <= (GC roots)
```

Reached from `(Global handles)` and `C++ Persistent roots`, **not** from `(Stack roots)`, so it is real
retention rather than a conservative-stack artefact.

**The cost is one panel per page and it does not accumulate.** The cache holds one array and the next editor
that takes a transaction replaces it: twenty-four settled turns hold one panel, eight hold two, and a later
cycle visibly releases an earlier one — the signature of a single slot being overwritten. Nothing on our side
can clear it: the cache is keyed on `state.plugins` by identity and is module-local, so neither
`Editor.destroy()` nor any cleanup of ours reaches it. Upstream's own shape would be a `WeakMap` keyed by
state, or no cache at all.

**The "a settled turn leaks" finding does not survive its own warm-up.** Past thirteen warm-up cycles per arm,
a real settled-turn cycle reads 0 nodes and 0 listeners, and the fake arm reads the same with the previous
shape's ramp residue releasing inside it. At twenty-four cycles the **fake** engine held four panels and the
real one held one. So the transport is not a retainer, and the earlier 1-to-3 extras were the ramp plus a
roving V8 slot — `AllocationSite -> FeedbackVector -> AccessorPair -> getter closure -> props`, one per
object-literal site rather than per cycle, which this spec's tail had already predicted and which is now named
with its path.

### Three instrument corrections worth more than the result

- **A dominator read cannot attribute a detached DOM node here.** `idom(ShadowRoot)` is `(GC roots)` in every
  snapshot, because a detached panel is reachable from more than one root subtree. The useful question is
  which root subcategories reach it and by what path, computed per subcategory.
- **A plain BFS invents retainers through WeakMap value edges.** Gated properly — open an entry only once its
  key is reachable, to a fixpoint — the ephemeron pass adds _nothing_ (1,251,781 reachable either way). An
  ungated read blamed Effect's module-level `suspendedStreams`; that is the third time this spec has recorded
  the same trap.
- **`detachedness` is 0/1/2, not 0/1** (`kUnknown`/`kAttached`/`kDetached`). Reading `=== 1` as "detached"
  selects **attached** nodes, which is how a walk from a detached shadow root swallows `HTMLDocument` and
  reports every bound test helper as a retainer. The `mounted` lane's parser has this bug; fix it before
  reusing it.

## The paths nobody had measured

All of them, measured the same way: Chromium, three collections 150 ms apart before every reading, three warm
cycles then **three consecutive batches of eight**, a control doing nothing in the same run, a `WeakRef` per
cycle to whatever the path creates, no locator and no `userEvent` inside a measured window.

**Every one is clean.** Per cycle, batches two and three, nodes and listeners: the viewport pane 0/0, the
insights pane 0/0, the terminal pane with a real pty 0/0, the page inspector 0/0, a plugin enabled across a
mount and unmount 0/0, two widgets unmounted in either order 0/0, the pip window 0/0, the quick terminal 0/0,
a plugin dialog 0/0, a pasted text file 0/0, a pasted image 0/0 after its first batch, and a long streaming
session 1/1 falling to −1/0.9 — with the heap in every row falling batch over batch towards its floor, which
is the shape of a warm-up rather than a slope.

### The one thing that looked like a leak, and its owner is the console

The recorder pane kept **27 of 27** panes it had ever rendered, at 22 nodes and ~190 KB a cycle, steady across
batches. One `Runtime.discardConsoleEntries` before each reading, nothing else changed: **0 nodes, 0
listeners, 1 of 27 alive**.

Named by cutting one thing at a time, each a full run: the panel's own JSX and hooks are clean; restoring only
the scope finalizer brings it back; making that finalizer trivial removes it; keeping the real rpc but not
logging its failure removes it. The chain is `plugins/recorder/src/panel.ts` wrapping `presence` in a warn
that carries the error object, the finalizer calling `presence(false)` as the pane closes, that call failing
in the fixture, and the warn reaching the console **with the object attached** — Blink's console message
storage then keeps the object, whose cause chain reaches the plugin's panel closures, which capture the pane.
It is the same "options capture the component scope" amplifier this spec already describes, with a console
entry in place of a query. The finalizer is not hanging: presence started 27 and settled 27.

**Consequence for the protocol, and it is now part of it:** any measured path that logs an object keeps that
object's whole graph alive until the console entry is dropped. A probe must discard console entries before
collecting, or it will read a console entry as a product leak. The gate's own cycles read 0/0 without it, but
nothing stops the next log line from changing that.

### Two instrument lessons from the same runs

A listener census that holds the listener **function** strongly is useless: the same run, same product, read
216-224 nodes and 115-119 listeners per turn instead of 1 and 1, because the registry retained every
handler's closure and through it the thread. Hold the target and the function weakly.

And the one surviving listener per streamed turn is the test's own fake: all 27 survivors are
`packages/test-utils/src/fakes/fake-channel.ts:49`, one abort listener per played reply, never removed.
Product-side the streaming path is flat, and the ~84 KB a turn is the transcript, which stops when the turns
stop.

### Not reached

A plugin's own browser part across a widget mount and unmount, for viewport, recorder and insights: their
packages cannot mount the widget and `packages/app` cannot import them without rewriting the lockfile. What
stands in its place is each plugin's pane mounted and disposed inside one mounted widget, plus a probe plugin
carrying a panel, a slot and a command across a real mount and unmount.

## A real engine

Every measurement before this one used the fake engine, an in-memory link that cannot leak a socket, a
subscription or a server-side row. The seam that fixed that: `test` from `@conciv/backend-test-utils` in
`packages/app/test/e2e`, with the widget mounted the way a host page mounts it — `mountConciv` given
`apiBase` and `engineToken` from a real `createEngine()`, so a real engine in node is reached from the
browser over a real WebSocket. `renderTestApp` cannot carry this (no `mountConciv`, no Shadow DOM, no tab
claim, a memory draft store), and the root `e2e/` host apps give no heap access.

**Warm, the two engines read the same.** Six batches of eight cycles in one page, three collections 150 ms
apart before every reading, a `WeakRef` per cycle: a real open-and-unmount cycle is 0 nodes, 0 listeners and
88 KB; the fake one in the same page and run is 0 / 0 / 85 KB. The roots alive at the end are the first cycle
of each new shape (`[8, 16, 24]` of 36 mounted) — the one-time cost this spec documents — and index 0 is
free, so the focus claim holds over a real connection.

- **Sockets: one opened and one closed per cycle, exactly.** Every real batch of eight is eight created and
  eight closed, including cycles unmounted mid-stream. None survives a cycle at any depth.
- **Timers: nothing survives.** A census of every `setTimeout` of 400 ms or more and every `setInterval`, by
  delay and stack, reads zero alive at every reading in every batch — no reconnect, no heartbeat, no
  collection timer. (The patch is installed after module import, so a module that captured `setTimeout` at
  import time would be invisible; none of the client's call sites does.)
- **Mount latency is flat**: 150 ms median from `mountConciv` to a usable composer over 42 real cycles,
  unchanged while the engine's session table grew from 1 to 15 rows.

### What only the real engine could show

**A settled turn leaves panels alive.** A cycle that types, sends, waits for the answer and unmounts holds
1 to 3 of 8 panels per real batch; the identical cycle on the fake engine holds 0 of 8, in the same page and
run. It needs the turn both sent and settled: a cycle unmounted mid-stream holds nothing in both arms, and a
typed-but-unsent draft releases within 5 s. Not the socket (created equals closed), not the collection timer
(census empty), not duration (a 1 s settle before unmounting reads the same), and not bounded by 25 s. The
retainer is **not yet named** — deliberately, rather than handing over a shortest-path walk this spec has
twice called an artefact. A lane owns it.

**The engine accumulates one session per sent cycle.** `sessions.list` grows 1 → 7 → 13 → 19 → 25 over four
real batches of six; cycles that only open the panel add none, and nothing reclaims them. This is the
server-side half of "every mount opens a new session": the row appears the moment the reader sends. Not page
memory — unbounded engine state for a page that loops demos. **The fake engine does not grow**, which makes
this the first place in this investigation where it was not a fair stand-in.

`tabs.list` stays 0 throughout: a tab row is held by its socket and leaves when the socket closes. Each cycle
logs one `POST /tabs.state 500 Peer was closed`, the claim racing its own unmount — noisy, nothing left
behind.

### A user-visible defect found on the way

**About one mount in thirty never gets an editable composer.** `ui-kit-tap/src/host-in-page.ts` waited on a
`MutationObserver` pointed at `document`, which never sees an insertion into a shadow tree, so a host that
becomes connected by being inserted into the widget's shadow root never started its editor — the panel
renders fully and nothing in it is editable. Proven with no engine involved: a field rendered into a
detached container and appended into a shadow root stays unstarted, and one irrelevant document mutation
starts it at once. The widget usually survives because something else mutates the document just after the
pane mounts; a real connection moves the timing and the latch is the last word. Fixed by polling
`element.isConnected` on an animation frame, stopped by the owner's cleanup.

### Not measured

Engine-side handles, subscriptions and peers: nothing in the rpc contract reports them, and reading the
engine process's own counters would need a new browser command in a published package. The browser-trust
rows each token exchange writes: no rpc lists them. Firefox: the browser project is Chromium only.

## Firefox

The spec said "Chromium only" because every instrument used was CDP. That qualifier is now lifted for the
three questions below, measured in headless Firefox 157 driven by Playwright against a **real host page** —
a Vite server loading the built `packages/app/dist/mount.js` with its externals resolved from
`node_modules`, which is the shape an npm consumer gets — with the panel driven only through the public
`conciv:panel` event and readiness hand-polled in the shadow root.

**Collection in Firefox is induced, not commanded.** No `window.gc`, no `FuzzingFunctions` outside a fuzzing
build, no `SpecialPowers` outside mochitest, no CDP, and `measureUserAgentSpecificMemory` absent. Pressure is
applied instead: ten rounds of large buffers, many small objects, and — the part that matters — 3000 detached
elements each with its own shadow root and a reference cycle, because a shadow root is freed by Firefox's
cycle collector, which byte pressure alone does not reach. Every settle carries a positive control (a dropped
shadow tree, collected in 39 of 39 cells) and a negative one (a deliberately held node, alive in every run).

**One settle is not enough, shown rather than assumed**: three runs that read after a single settle disagreed
with each other (`[]`, `[3,4,…,12]`, `[19,33,34]`); after two settles all six runs agree exactly. That is the
Firefox cousin of this spec's "two collections is not enough" rule, and a single-settle reading there is
worthless.

The three answers, six runs, converged figures identical in all of them:

- **The first panel's shadow root does not survive.** Index 0 — the first widget the page ever mounted, the
  only slot that discriminated the claim from the pin in Chromium — is free in every run. After 13 launcher
  cycles (19 in the longer run) not one root is alive. After the open phase exactly one is: always the page's
  **first open** cycle, 13 at N=10 and 19 at N=16 with fifteen more cycles after it — the one-time first-open
  cost this spec already documents, not a pin.
- **Listeners do not accumulate at either depth.** Survivors are 27 from the page's first mount at the
  launcher depth and 206 (27 + 179 from the first open) after the open phase — identical at N=10 and N=16, so
  the spec's own test, growth that scales with N, returns zero.
- **Nothing is left in the host document.**

**The zag mechanism is real in Firefox and the claim closes it there**, proved by intervention in isolation
with no product code involved: a page importing `@zag-js/focus-visible@1.47.0` directly, calling
`trackFocusVisible({root})` on a detached shadow root, dropping every reference — the root stays alive through
two settles and is freed by firing `beforeunload`; the same call with `root: document` leaves it free
throughout. So a regression in the claim would reproduce in Firefox.

Two things that run only in Firefox gave evidence nothing else did. Firing `beforeunload` by hand in the
widget frees **no** root but does free exactly eight registrations — zag's own global tracker on the host
page's `document` and `window` — which is direct evidence the tracker was set up against the host page rather
than our shadow root. And across 23 to 35 cycles the census records **exactly one** `window beforeunload`
registration, which is in-page evidence that the built bundle and the Ark components share a single copy of
`@zag-js/focus-visible` — the thing `focusTrackerCopies` guards at build time.

Not measured in Firefox: the widget with the claim removed, which would require editing product code. The
isolated control covers the mechanism.

## The gate

Two cases of the memory journey, in the suite that already drives the public handle
(`packages/app/test/e2e/mount.e2e.test.ts`), plus one short journey about the focus claim declared before every
other in the file. Nothing tests an internal module; each journey does what a host page does.

**What a cycle actually costs, read every four cycles over forty.** Three collections 150 ms apart before each
reading, locator-free, driven through `PANEL_EVENT` and hand-polled, one fake engine for the run, with a
`WeakRef` per cycle:

```
launcher  upTo  4: 8.5 nodes  6.75 listeners  9680 KB/cycle  held []
          upTo  8: 0          0                151 KB        held []
          upTo 12: 6          2.75             613 KB        held [8]
          upTo 16: 0          0                 37 KB        held [8]
          upTo 20..40: 0      0              25-41 KB        held [8] plus the latest
open      upTo  4: 163.5      39.75           2983 KB        held [0]
          upTo 12: 102        39.25           1366 KB        held [0,8]
          upTo 16..40: 0      0              30-66 KB        held [0,8]
draft     upTo  4: 313.5      88.25          14550 KB        held [0,3]
          upTo 12: 118.75     39.25           1809 KB        held [0,5,8,11]
          upTo 16..40: 0      0              57-90 KB        held [0,5,8] plus the latest
```

So **a cycle leaves nothing, once the page has stopped warming up**: exactly 0 nodes and 0 listeners a cycle at
every depth from cycle 13 on, and a few tens of KB of heap. Every non-zero step coincides with a root the page took
hold of, which the weak references name. The ramp before it is warm-up, not growth: it is over by cycle 8 at
launcher depth and by 12 to 13 at the other two, and it does not transfer between depths — the open depth ramps for
twelve cycles in a page that has already run forty launcher cycles.

**The old gate measured the ramp.** It warmed three cycles and measured two and then ten, so its whole window sat
inside it: a launcher batch read 255 to 333 KB, 2.4 to 3 nodes and 1.1 listeners a cycle across five runs, and the
budgets were sized to pass that — 4,000 KB of residue plus 400 KB a cycle at launcher depth, against which an
injected 300 KiB and one window listener per mount is 5,800 KB of 8,034 allowed. The per-cycle readings it computed
were never asserted on at all. Its open-depth ceiling was also not slack: `TWO_PANELS_BEHIND` (950 nodes, 340
listeners) failed 1 of 3 clean runs, because what the counters see at open depth is one to three recent panels still
in flight, `overMany` reading 405, 810 or 1215 nodes in three runs of the same code.

**What it asserts now.** Per variant: warm thirteen cycles, read, run seven, read, with a widget-free control
variant of the same length in the same case as the floor. A batch may leave the floor's own growth, plus what the
widgets the page took hold of while the batch ran are still holding — the weak references name them, and each one's
residue is counted, not guessed: the nodes under its root, walked at the moment the census reads it, and the
listener and heap share of one widget at that depth in the same proportion as those nodes are of one widget's
nodes — plus 1.5 nodes, 0.5 listeners and 150 KB a cycle. Measured three runs, each clean:

```
launcher 0 nodes  0 listeners  178-191 KB over 7 cycles, 0 widgets taken hold of
open     0        0 / -1       316-334 KB
draft    0        0            307-333 KB
```

against a floor of 7 nodes, 0 listeners and -4 to 41 KB. The same code with 300 KiB and one window listener
retained per mount reads 7 listeners and 2,269 KB and fails on both. Two reads a variant instead of four make the
case cheaper than the one it replaces: 7.9 s and 6.2 s against 8.7 s and 7.3 s in a full-file run.

- What a per-cycle assertion can and cannot catch, measured: the heap channel catches a per-mount leak above about
  250 KiB at launcher depth. Nodes and listeners sit at exactly zero, so a one-listener-per-mount regression is
  caught only while the census reports no new widget held — one held widget is 11 to 18 listeners and 24 to 27
  nodes, which is more than seven mounts of such a leak, which is why the residue term comes from the census rather
  than from a constant.
- **Why the residue is measured per root and not per root held.** A flat widget's worth per held root pays a
  regression that holds one _otherwise empty_ detached root for a full panel: 500 nodes, 180 listeners and 4,000 KB
  of slack, enough to hide 7 listeners and 2,100 KB of unrelated growth, which is more than the injected leak the
  gate is sized to catch. The census cannot say what a root retained or why it survived, but it can say how large
  it is, so that is what it pays for: an empty root now earns about one node and nothing else, while a live panel
  still earns a panel. What the walk sees, measured on a root held strongly through its unmount and three
  collections: 23 nodes for a launcher widget and 406 for one whose panel is open, counted from the host element
  down, through the shadow root and any nested one (20 and 395 counted from the shadow root alone). Those are the
  figures the proportion is calibrated against: 23 of `ONE_LAUNCHER_BEHIND`'s 40 nodes pays 14.4 of its 25
  listeners, and the counters attribute 24 to 27 nodes and 11 to 18 listeners to a held launcher widget, so the
  walk under-counts by 1 to 4 nodes and sits mid-range on listeners. That shortfall is inside the 10.5 nodes a
  batch already allows; two roots newly held in one seven-cycle batch would be the first case to test it, and no
  clean run has ever held more than one.
- **What the gate still cannot catch, stated rather than implied.** A leak that holds no shadow root of ours raises
  no census count at all, so it is caught only by the per-cycle allowance above it: one inert detached node per
  cycle is 7 nodes against 10.5 allowed and passes, and so does anything under 150 KB a cycle. External backing
  stores are invisible to the heap channel in any amount — 300 KiB of `ArrayBuffer` a cycle reads as 0 KB, measured
  in the instrument section below. The per-cycle allowance is not tightened to close that: clean runs read exactly
  0 nodes and 0 listeners, so the headroom is already all margin, and the three runs behind these numbers are not
  enough to justify spending it.
- Each cycle mounts through `mountConciv`, awaits a settled mount, and the draft case opens the panel and types one
  keystroke; the draft read-back and the settings visit run after the last measurement. What the protocol excludes
  from a measured window is a resolved locator, not every helper from `vitest/browser`: `userEvent.keyboard`
  resolves none, and measured on its own against a control that creates and removes the same field without typing,
  it leaves 0 nodes and 0 listeners over 14 cycles and about 1.4 KB of heap a call — 10 KB of the 1,050 KB a batch
  allows. CDP `Input.insertText` costs 0 nodes, 0 listeners and under 0.1 KB a call and would do as well; there is
  no reason to prefer it. A persistent field typed into across cycles does grow by one node a keystroke under both,
  which is the element's own editing residue and not the keystroke's: the widget's composer is built and destroyed
  inside each cycle, so it never accumulates it.
- The three journeys together: the focus claim (the page's first widget, and every navigation its reader cancels,
  with two widgets mounted), the launcher and open depths with the census, and the draft depth with its own census,
  the read-back and the form census.
- Three collections 150 ms apart, per the protocol above.
- Acceptance: each assertion was seen to fail on code that has the defect — the claim reverted for the focus
  journey, an injected 300 KiB and one listener per mount for the budgets, and a balanced-but-false
  `removeEventListener` pair for the form census.

**What the instrument does and does not see**, measured with a control that retains a known amount in the test
frame: `Runtime.getHeapUsage` reports ten retained 300 KiB strings as 3,001 KB and 100,000 small objects as
4,385 KB, so it sees the page's heap to the KB; it reports ten retained 300 KiB `Uint8Array`s as 2 KB, because
array buffers are external to that figure. `Memory.getDOMCounters` sees nodes and listeners created in the test
frame exactly (20 and 10 for 20 and 10 of them). `performance.memory.usedJSHeapSize` moved 0 KB for all of it and
is useless here. Disposing the fake engine after thirty cycles returns 1 KB, so none of the measured growth is the
test's engine.

Budget: `@conciv/app` goes from `testBudget: 7` to 8 for the focus-claim journey. It cannot fold into the journey
that already mounts the page's first widget: that journey resolves locators against that widget's panel, and
measured at its end, with the claim in place, its first root is still alive. It cannot fold into the memory case
either, which is the whole finding above.

## The closed pull requests, audited, and the one row that did not carry

Four closed-unmerged pull requests had dealt with leaks before this work began. Read against the branch, three
were fully covered and one left a row behind.

- **#1605** (web-vitals, the scroll listener, the fake connection) is covered: each of its three retainers is
  released on the branch, and the fake connection's per-turn abort listener is the test channel's, not the
  product's.
- **#1529** (the drafts close and the revoked blob URL) is covered by the per-operation connection and the
  disposal that clears `chunks` and `chunkIds`.
- **#1492 / #1611** (the session-create disposal path) is covered **except at one call site**: the own-`createRoot`
  plus `queueMicrotask` shape that #1611 introduced reaches `live-sessions.ts` but did not carry to
  `createChatSession`. Nothing measured holds there today, because no measured cycle creates a session, so this is
  recorded as an unverified gap rather than a leak.
- **The `disposeRouter` patch and the `@tanstack/query` 5.108.7 bump are refuted**, not fixes: neither changes any
  reading, and the retainer each was meant to address is released by the branch's own cleanup.

### The biggest single retainer of the investigation, found in that audit

`MutationCache.clear()` never calls `destroy()` on the mutations it drops — only `QueryCache.clear()` does, through
`remove()` to `query.destroy()` to `clearGcTimeout()`. Every `useMutation` observer that unsubscribes at unmount
re-arms a 300 s collection timer in `removeObserver`, and `client.clear()` then drops the cache without cancelling
it. The timer's closure reaches the mutation, the mutation reaches its observer, and the observer reaches the
component scope and through it the widget's whole shadow root.

Measured over a login cycle, which is the one cycle that runs a real mutation on a single hand click (the fake
engine with `loggedIn: false` and a login code — a rename cannot drive a locator-free cycle, because `renamable()`
needs a session row that a fresh mount does not have):

|        | nodes/cycle | listeners/cycle | heap/cycle | timers/cycle | roots alive               |
| ------ | ----------- | --------------- | ---------- | ------------ | ------------------------- |
| before | 94          | 32              | 968 KB     | 2            | 20 of 20                  |
| after  | 0           | 0               | 38–46 KB   | 0            | 1 (the known first mount) |

The fix destroys each mutation before clearing, inside the existing cancel-then-clear cleanup. `Mutation` has no
execute-time re-arm — nothing in its own `execute` re-installs the timer in a `finally` — so one `destroy()` is
final, and an in-flight mutation is unaffected: with the engine holding `auth.requestCode`, the code still printed
in both arms.

### Still unproven, stated rather than implied

No test asserts that a pasted blob URL is **actually revoked** after unmount. The drafts tests assert that the
slot is gone and that a disposed store hands back `undefined`, which is the store's side of the contract; whether
`URL.revokeObjectURL` ran for every URL the session minted is not checked anywhere. The heap channel cannot see it
either, since an object URL's backing bytes are external to `Runtime.getHeapUsage`.

## A delete that succeeds and is undone a millisecond later

The drafts journey's two cases shared one store, and the second read a session the first had typed in. Two
separate races were behind that, and the first fix was necessary without being sufficient.

**The delete raced an open connection.** `emptyDrafts()` resolved on `blocked` as well as on `success`, and a
blocked `deleteDatabase` has deleted nothing yet — it completes when the last connection closes. So whenever any
connection still held `conciv-drafts`, the helper carried on with the previous case's data. Measured with a probe
that opens the database, puts a document in it and calls the old helper: it resolves inside 200 ms with the
database still there. With the `blocked` listener gone it resolves only after `close()`, and the delete lands.

**Then an open raced a completed delete**, which is the one that only CI saw. Recording every
`IDBObjectStore.put` through a real cycle:

    unmountedAt 9532, deletedAt 9537, lastPutAt 9538
    afterDelete  [{store: 'documents', key: 'ses_cycle0', at: 9538}]
    keysNow      ['ses_cycle0']        three seconds later

One millisecond after a successful delete the key is back: the pending write opens the database, which recreates
it, and the put lands. The delete was not lost, it was undone. Typing one draft writes its key **5 times** when the
poll is awaited first and **51** when it is not, and the journey's poll converges on the _first_ of them while the
rest keep coming with nothing in front of them — which is why this is a coin flip locally and a loss under CI load,
where the two app e2e files run in parallel in one browser (nothing sets `VITEST_MAX_FORKS`, so `workerCap()`
returns `undefined`) and share an origin.

**No barrier closes it.** A draft typed just before an unmount is _meant_ to land after the unmount; there is no
public signal for "the write chain has drained"; and `browser-setup.ts`'s own `clearBrowserProfile`, which runs
after every case rather than every file, races those same writes. Proving the store empty when `emptyDrafts`
returns proves nothing a millisecond later.

So each case reads only the keys it declared — the eight cycles assert their eight, the long draft asserts its one
— and the file's sessions were renamed (`ses_draftskept`, `ses_draftscycle0…7`), which also ends a second hazard:
`mount.e2e.test.ts` seeds `ses_kept` in the same origin, so a draft of its own under that key could have reached
this file's assertions.

What that gives up, stated rather than implied: a draft the product writes to some third key _beside_ the right one
is no longer seen by this file. What it keeps is the defect worth catching, the right text under the wrong key,
because such a write moves rather than duplicates. Verified by injecting it — `setDocument` writing `${key}x` in
`packages/frontend-defaults/src/runtime/persistence/drafts.ts` — which fails both cases with an empty map where
each declared key should be. The reported CI failure is tolerated where it must be: with `ses_draftscycle7` holding
cycle 7's text in the store before the second case mounts, the second case passes.

Not done, and deliberately: `maxWorkers` is left uncapped. A cap would make the package serial and slower and would
hide the ordering rather than close it, and with the race closed and the collision renamed away there is nothing it
would buy.

## The gate adopts its own console rule, and the one assertion that is not yet settled

Two things changed in the gate after the branch was otherwise finished, both worth the record.

**Every reading now discards the console entries first.** The console finding above was measured by a probe and
written down here, and then no reading in the gate did it: before this change a search for
`discardConsoleEntries` across the repo returned one hit, in a diagnostic added minutes earlier. `read()` in the
memory journey and `collect()` in the focus-claim journey each send `Runtime.discardConsoleEntries` before their
collections now. Measured over two runs of both memory cases per variant plus six further samples of the
launcher-and-open case, per batch of seven cycles, as nodes / listeners / heap KB:

|            | without the discard                 | with it                            |
| ---------- | ----------------------------------- | ---------------------------------- |
| floor      | 7 / 0 / 9, 9, 19, 19                | 7 / 0 / 12, 13, 19, 24             |
| launcher   | 0 / 0 / 224, 228, 224               | 0 / 0 / 227, 227, 228, 230         |
| open       | 0 / 0 / 398–486, mean 431.75 over 8 | 0 / 0 / 410–475, mean 434.4 over 8 |
| draft      | 0 / 0 / 293, 289                    | 0 / 0 / 309, 289                   |
| roots held | 3 of 41, 2 of 20                    | 3 of 41, 2 and 3 of 20             |

Nothing rises and nothing falls: nodes and listeners are 0 in every batch of both variants, and the open depth's
two means differ by 2.6 KB over seven cycles against the 1,050 KB a batch allows, inside a per-variant spread of 88
and 65 KB. No threshold was touched. The first four samples at open depth read 428 against 456 and looked like a
28 KB rise, which the next four collapsed — a four-sample reading of this instrument is not a finding, which is
the same lesson the ramp taught and worth repeating here. So the discard buys nothing in today's readings, exactly
as the spec predicts for cycles that log nothing pinning; what it buys is that the next log line added anywhere
under a measured cycle cannot be read as a product leak.

**The first assertion of the focus-claim journey is intermittent on CI and the cause is not yet known.** It failed
once in four CI attempts of this branch — the shadow root of the page's first widget still alive after its unmount
and three collections — and passed on a re-run of the same commit and on the next push. It has never failed
locally in any run. Nothing was weakened to get past it: the assertion's strength, `COLLECTIONS` and `SETTLE_MS`
are as they were.

What the case now does instead is answer the question its next failure asks. On failure only, it escalates from
the surviving weak reference and puts the reading in the assertion message: how many elements the root still
holds, whether the host element still carries a widget root, the DOM counters and heap, and then a fourth
collection, a second of quiet and a fifth, and the entries logged since discarded before a sixth. **Freed at the
fourth or fifth names an unfinished teardown; freed at the sixth names a line logged during the collections
themselves; alive after all three says the product holds it.** Both readings were proved against a scratch copy: a
strong reference held across the unmount reads "still alive" at all three steps, and a root logged once as a
console argument reads "freed" at the sixth. The assertion reads a boolean captured before the escalation, so
those extra collections cannot free the root into a pass, and a passing case sends no extra CDP call.

Until that log exists, the honest statement is that this branch's central claim is green on CI and was once not,
for a reason nobody has named.

## What this spec will carry when they report

- The ranked list of retainers, each with its owner and the release that frees it.
- The fix shape per retainer: which file, who releases what, and the measurement that proves it.
- One gate in CI that fails when any part of this regresses, and proof that it fails on code that leaks.
- Whatever was refuted, so nobody re-derives it a third time.
