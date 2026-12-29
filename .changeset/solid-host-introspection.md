---
'@conciv/frontend-plugin-api': patch
'@conciv/app': patch
'@conciv/it': patch
'@conciv/unplugin': patch
---

The page plugin reads a Solid host the way it already reads a React one: the component tree, the component that rendered an element with its source location, props and signal values, and a live signal write. A plugin reaches it through the new `SolidTree` contract, beside `ReactTree`.

Solid exposes no global devtools hook, so the host's own `solid-js` module is reached through the URL its dev server served - only a URL on the page's own origin that arrived as a script, never one the page merely fetched as an image or a stylesheet - and the connection answers which major replied: Solid 1 is read through the owner that runs each component's body, Solid 2 through its `DEV` getters, `_devElement` and `_loc`. Nothing loads on a page that was served no Solid module.

On a host whose own `solid-js` is not on the 1.x line, the widget now keeps the Solid copy that ships beside its bundle instead of resolving the host's, which on a Solid 2 host had no `./web` export and stopped the widget mounting at all.

On a Vite host whose own `solid-js` is not on the 1.x line, the widget's own files — its entry, the chunks it loads, that copy's own modules, and the ones the host prebundled — resolve `solid-js` and its subpaths to the copy beside the widget's bundle instead of the host's, which has different exports.

A host whose own `solid-js` major is not the widget's now gets a self-contained widget build that carries its own Solid, Ark and ui kits, because the host's compiler would otherwise compile the dependencies we externalize — `@ark-ui/solid` ships raw JSX — against its own Solid. The default build is unchanged and still externalizes them, so a plugin the widget loads keeps sharing one Solid and one Ark with it.
