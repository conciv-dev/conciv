---
'@conciv/app': patch
'@conciv/client': patch
---

`createConciv` takes `engine`, a connection to the engine that the host page already holds (an engine in the page, a worker over a `MessagePort`, an iframe bridge). It replaces `apiBase` and `engineToken`, the type refuses both together, and the host owns and closes the connection. `EngineBinding`, the `{apiBase, connection}` shape it takes, is now exported from `@conciv/client`.
