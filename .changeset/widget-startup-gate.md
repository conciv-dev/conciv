---
'@conciv/app': patch
---

The widget's startup is owned by the providers: the router context carries only what a `beforeLoad` or a loader
reads, and `HistoryProvider` gates on its own first read, so the router is made over a history that has already
restored.
