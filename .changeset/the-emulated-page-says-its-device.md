---
'@conciv/plugin-viewport': patch
---

While the viewport plugin is showing a page at another size, `<html>` says which one: `data-conciv-viewport="390x844"`, replaced when the size changes and removed when the page goes back to the real window. A stylesheet, a page script or a reader in devtools can tell what it is looking at without measuring the frame.
