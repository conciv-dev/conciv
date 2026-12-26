---
'@conciv/app': patch
---

The first panel a page opens is no longer kept for the life of that page. zag's focus-visible setup registers one `beforeunload` listener per window to tear its own tracking down, and the listener's closure captures the root it was first called with — in the widget that root is the panel's shadow root, so a widget that unmounted stayed reachable from `window` with its whole detached panel behind it: 404 DOM nodes, 157 event listeners and about 3.5 MB, held until the page itself went away, whatever the host mounted or unmounted afterwards. The patched listener captures the window the teardown already derives and uses for everything else, so nothing of the widget is held. Measured over three mount, open and unmount cycles: 776 nodes and 221 listeners before, 369 and 64 after, and no cycle's shadow root alive once the next cycle has run.

The mount-and-unmount gate was rewritten around what that defect taught, and then around what its own readings
turned out to be. It holds a weak reference to every cycle's shadow root and reports which of them are still alive,
and it now waits for the page to stop warming up before it measures anything: read every four cycles over forty, a
mount-and-unmount cycle costs about 330 KB of heap and two or three DOM nodes a cycle for its first twelve cycles
and then exactly nothing — 0 nodes, 0 listeners and 25 to 90 KB a cycle, at every depth, for the twenty-eight after
that. The old gate warmed up three cycles and measured the next twelve, so its whole window sat inside that ramp,
and its budgets were sized to pass it: 4,000 KB of residue plus 400 KB a cycle, which an injected leak of 300 KiB
and one window listener per mount passed at both two cycles and ten. It now warms thirteen cycles and measures
seven, and what a batch may leave is the control's own growth, plus one widget for each one the page took hold of
while the batch ran — counted by the weak references, not guessed — plus 1.5 nodes, half a listener and 150 KB a
cycle. Measured three times over, a clean launcher batch leaves 0 nodes, 0 listeners and 178 to 191 KB over seven
cycles, a panel batch 0, 0 and 316 to 334, and a draft batch 0, 0 and 307 to 333, with no widget taken hold of in
any of them; the same injected leak reads seven listeners and 2,269 KB and fails. Two reads a variant instead of
four make the whole case cheaper than before.

The gate also no longer claims that the roots of its own first cycles stand for the one root zag can capture. That
holds only for the first widget a page ever mounts, which in a file of journeys belongs to an earlier one: with the
claim reverted, the case fails on its own and passes in a full-file run, where zag pins a root that predates the
census. A journey of its own, before every other in the file, mounts that first widget, keeps a weak reference to
its shadow root and asserts the page lets go of it — which fails both ways round with the claim reverted.
