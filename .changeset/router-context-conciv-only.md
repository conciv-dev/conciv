---
'@conciv/app': patch
'@conciv/client': patch
---

The widget's router context holds only `conciv`; its screens read the engine, login, platform and page host from hooks. The storage-full notice is a callback the widget passes to its local persistence. One login provider owns the login: the link code, the one login query, its start at page load and its reset when trust comes back; the login screen no longer opens by itself.

`@conciv/client` re-exports TanStack Query's `queryOptions`.
