---
'@conciv/plugin-viewport': patch
---

A new opt-in plugin, `@conciv/plugin-viewport`, which will show the page at another viewport size in the user's own browser tab, with no iframe and no reload. This first piece is the package itself: its rpc contract (`get`, `set` and the `changed` event over a `{tabId, size, presetId}` state, with each side of a size a whole number of pixels between 200 and 4000) and its error catalog (`NO_RUNTIME`, `SIZE_REFUSED`, `PAGE`). The runtime, the engine part and the browser part follow.
