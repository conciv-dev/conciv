---
'@conciv/app': patch
'@conciv/unplugin': patch
---

The widget ships a second bundle that carries its own Solid, Ark and ui kits, and a host whose own `solid-js` is not on the widget's major line is served that one. On such a host the previous bundle still asked the host to resolve and compile the widget's shared packages, and `@ark-ui/solid` ships raw JSX, so the host's own Solid compiler emitted Solid 2 JSX inside the widget's tree and the widget died on a missing `getListener`. The standalone bundle leaves the host nothing of the widget's to resolve or compile; a 1.x host keeps the default bundle, with the shared packages external.
