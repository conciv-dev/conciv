---
'@conciv/ui-kit-system': minor
'@conciv/app': patch
---

The tree a JSON view had is now a kit part. `TreeView` wraps Ark's tree-view as compound parts under Ark's own names — `Tree`, `Branch`, `BranchControl`, `BranchIndicator`, `BranchText`, `Item`, `ItemText`, each styled with the kit's tokens and keeping Ark's props — alongside `createVirtualTreeRows`, the primitive that windows a tree's visible nodes at a fixed row height, and re-exports of Ark's `useTreeView` and `createTreeCollection`. `VirtualJsonTree` keeps its props and what it renders, and is now one consumer of those parts; its JSON adapter is all that remains in its file. Plugins reach the same tree through a new `TreeView` on the internal ui, generic over the caller's own row: it takes the roots, a key and a children reader, renders each row through a callback, and reports expansion, selection and row hover.
