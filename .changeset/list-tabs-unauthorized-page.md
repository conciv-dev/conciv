---
'@conciv/backend-defaults': patch
'@conciv/client': patch
'@conciv/errors': patch
'@conciv/protocol': patch
'@conciv/serve': patch
---

`list_tabs` lists a page whose widget is not authorized yet, so an agent no longer concludes nothing is open. The row is `{tab, project?, branch?, root, href, pageTitle, state: 'unauthorized', authorize}`, where `authorize` says to ask the user to enter the 6-digit code the dev server printed, or to open its Link line. `execute_typescript`, `discover_tools` and a direct tool called with that tab fail with `ai.TAB_NOT_AUTHORIZED`, naming the page and the same fix. The widget sends its page's origin, path and title in the socket's `conciv:trust` frame (`SocketTrustFrameSchema` takes an optional, bounded `page`; `makeBrowserEngineConnection` takes a `page` option); the engine keeps it only while that socket is open and untrusted, at most 32 pages, and it grants that socket nothing.
