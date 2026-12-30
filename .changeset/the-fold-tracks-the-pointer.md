---
'@conciv/app': patch
---

The title bar's fold now follows a trackpad instead of trailing it. Every scroll event carried the same 150ms transition, and a trackpad delivers an event every few milliseconds, so the transition was re-aimed about twenty-five times before it could finish and the bar stayed a transition-length behind the finger — a third of its travel on fine deltas. The fold now animates only when a single scroll event moves it further than its own settle would move it in one frame, read off the easing the settle actually runs on rather than off a linear clock, and then for the share of the settle that distance is, so fine deltas are written straight through at any panel width and a coarse wheel notch or a fling is still smoothed. Reduced motion still writes no transition at all.
