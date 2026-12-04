---
'@conciv/unplugin': patch
---

In a Vite dev server, a package the project depends on that a conciv plugin resolves (such as the TanStack devtools the TanStack plugin wraps) is no longer externalized by server-side rendering, so the server renders the same module as the browser and the page hydrates without a mismatch.
