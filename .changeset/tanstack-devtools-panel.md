---
'@conciv/plugin-tanstack': patch
'@conciv/app': patch
---

The TanStack plugin shows the app's own Router and Query devtools as tabs in the pane, against the live router and query client, on Vite hosts that have `@tanstack/react-router-devtools` or `@tanstack/react-query-devtools` installed. The page plugin's `ReactTree.rootFibers()` is now reactive: a reader re-runs when a React root mounts or unmounts. `ReactTree.watch(match)` is new: an Effect stream of the first fiber value `match` finds in the rendered roots, which follows React commits cheaply once found.
