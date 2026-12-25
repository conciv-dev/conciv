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

## What grows while the widget stays mounted

One mount, never unmounted, three collections before every reading, a control (panel open, nothing done) in
the same file. Values are deltas from the first sample, sampled every ten iterations:

```
routes   nodes [0,0,0,0,0,0]  listeners [0,30,60,90,120,150]  heapKB [0,965,1646,2489,2935,3339]   60 visits
sessions nodes [0,0,0,0,0,0]  listeners [0,0,0,0,0,0]         heapKB [0,457,842,1208,1477,1779]    60 switches
idle     nodes [0,0,0,0,0,0]  listeners [0,0,0,0,0,0]         heapKB [0,0,6,14,6,6]                120 s
resize   nodes [0,0,0,0]      listeners [0,0,0,0]             heapKB [0,149,265,304]               40 cycles
```

- **A settings route visit leaks three JS event listeners, every time, linearly, with the DOM node count
  exactly flat** (~67 KB per visit). No unmount is involved, so this is a second leak class, not the unmount
  one. It is also the cheapest reproduction we have of "a listener whose target outlives its owner".
- **A session switch holds ~36 KB**, with nodes and listeners both flat.
- Idle with the panel open is clean. Panel open and close while mounted is clean (~17 KB per cycle, 0 nodes,
  0 listeners over 20 cycles). Agent turns plateau: ~295 nodes for each of the first ten turns, then exactly
  zero for the next ten, because the virtualiser caps the thread's DOM.
- **CONCIV-125 is refuted as a DOM leak**: switching between 3 and between 10 sessions both plateau after the
  second switch (nodes +2464 then +5368, then identical for 22 more switches). What remains is heap only.
- A probe artefact worth knowing: keying listener registrations by the listener function alone blames
  `ui-kit-chat/src/behaviors/create-reader-input.ts` for a per-cycle `document pointerup`, because `release`
  is registered for both `pointerup` and `pointercancel`. Key by target, type and function.

## The gate

One test, in the suite that already drives the public handle: `packages/app/test/e2e/mount.e2e.test.ts`, a
new `describe` beside the existing mount journeys, which already use `cdp()`. Nothing tests an internal
module; the journey does what a host page does.

What it asserts, and why in this shape:

- One journey, consecutive steps: warm up three cycles, measure, run N more, measure, and assert the second
  measurement's per-cycle delta is no worse than the first's, for DOM nodes, listeners and heap, with the
  same assertion at N = 2 and N = 10. Counts that do not grow with N is the property; exact byte counts are
  not, and would fail across browsers and engine versions.
- Each cycle mounts through `mountConciv`, awaits a settled mount, opens the panel, types a draft with an
  image, unmounts, and the last cycle remounts and reads the draft back, so the gate also fails if a fix
  closes the leak by dropping the user's last edit.
- A control variant with no widget runs in the same test, as the floor.
- Three collections 150 ms apart, per the protocol above.
- Acceptance: it fails on `main` as it is today, and the failure is seen before any fix lands. A gate nobody
  watched fail guards nothing.

Budget: `@conciv/app` is at `testBudget: 5`. This adds one case, so the number goes to 6, with the account
in the PR body: no existing case measures memory, the mount journeys are behavioural and cannot carry a GC
measurement without destroying their own readings, and the drafts read-back step folds into this case
rather than adding a second.

## What this spec will carry when they report

- The ranked list of retainers, each with its owner and the release that frees it.
- The fix shape per retainer: which file, who releases what, and the measurement that proves it.
- One gate in CI that fails when any part of this regresses, and proof that it fails on code that leaks.
- Whatever was refuted, so nobody re-derives it a third time.
