---
'@conciv/unplugin': patch
---

On a Solid host, Vite now pre-bundles the Solid packages the widget uses (Ark UI with its Zag machines, and lucide) instead of serving each of their files on its own: the conciv plugin hands the host's own `vite-plugin-solid` to the dependency optimizer for `.jsx` files only, so the widget loads with 546 requests instead of 977. Nothing new is installed; a host without `vite-plugin-solid` (React, Preact, plain) is unchanged.
