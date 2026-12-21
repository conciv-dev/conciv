---
'@conciv/app': patch
---

The widget's root route no longer assembles the shell's geometry: `shell/placement.ts` builds the launcher layout, the saved values, the dock, the panel size and the launcher machine itself and hands out one `Placement`, and the launcher reads its own state. The panel's address, commands and focus return move with it, and four defects go with the move: the quick terminal no longer throws while its load runs, the edge tab opens the panel instead of writing an open param onto whatever route is showing, a project's `defaultOpen` opens the panel without waiting for the preferences, and the dock surface opens it only on a panel route.
