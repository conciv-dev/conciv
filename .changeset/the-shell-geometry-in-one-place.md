---
'@conciv/app': patch
---

The widget's root route no longer assembles the shell's geometry: `shell/placement.ts` builds the launcher layout, the saved values, the dock, the panel size and the launcher machine itself and hands out one `Placement`, and the launcher reads its own working, waiting, locked and suppressed state. No behaviour changes.
