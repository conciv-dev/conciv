---
'@conciv/unplugin': patch
---

On a Solid host, Vite now pre-bundles the Solid packages the widget uses (Ark UI with its Zag machines, and lucide) instead of serving each of their files on its own: the widget loads with 550 requests instead of 977. This needs `unplugin-solid`, an optional peer dependency, so install it on a Solid host; without it the plugin logs one line and works as before. A React host installs and loads nothing new.
