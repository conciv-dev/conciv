---
'@conciv/app': patch
'@conciv/client': patch
---

The widget's router context holds only `conciv`; its screens read the engine, login, platform and page host from hooks. The storage-full notice is a callback the widget passes to its local persistence. One login provider owns the login: the link code, the boot login at page load and the spent-link notice's reset when trust comes back; the login screen no longer opens by itself. The login's writes (the link exchange, the code request) are mutations keyed by the engine's oRPC procedures; the login state is the engine connection's own trust status.

`@conciv/client` re-exports TanStack Query's `queryOptions` and `mutationOptions`.
