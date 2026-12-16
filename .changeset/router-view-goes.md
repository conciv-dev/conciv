---
'@conciv/app': patch
---

The widget's history provider now waits for the stored history's first read before it renders the router, and the router loads its first location itself. The router mounts when that read settles, and the first route shows when TanStack publishes its first pending or finished match, instead of nothing rendering until the route had loaded.
