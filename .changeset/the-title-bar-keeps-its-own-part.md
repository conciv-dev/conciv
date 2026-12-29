---
'@conciv/app': patch
---

The title bar keeps its own anatomy when the panel is movable. The drag handle no longer carries the launcher's panel part attributes onto whatever element it is spread on — the panel part belongs to the panel element, which already carries it — and every title-bar part now states its own `data-scope`/`data-part` last, so a caller's props can add behaviour to a part without taking over its identity.
