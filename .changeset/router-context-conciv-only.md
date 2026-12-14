---
'@conciv/app': patch
---

The widget's router context holds only `conciv`; its screens read the engine, login, platform and page host from hooks. The storage-full notice is a callback the widget passes to its local persistence.
