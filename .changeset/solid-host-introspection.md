---
'@conciv/frontend-plugin-api': patch
'@conciv/app': patch
---

The page plugin reads a Solid host the way it already reads a React one: the component tree, the component that rendered an element with its source location, props and signal values, and a live signal write. A plugin reaches it through the new `SolidTree` contract, beside `ReactTree`.

Solid exposes no global devtools hook, so the host's own `solid-js` module is reached through the URL its dev server served, and the connection answers which major replied: Solid 1 is read through the owner that runs each component's body, Solid 2 through its `DEV` getters, `_devElement` and `_loc`. Nothing loads on a page that was served no Solid module.
