---
'@conciv/app': patch
---

The widget's history provider now waits for the stored history's first read before it renders the router, and the router loads its first location itself. The widget's root renders as soon as that read settles, and the first route shows its pending view while it loads, instead of nothing rendering until the route had loaded.
