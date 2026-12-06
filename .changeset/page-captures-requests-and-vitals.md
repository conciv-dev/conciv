---
'@conciv/app': patch
'@conciv/protocol': patch
---

The page plugin logs the host page's requests and web vitals into the log store, each tagged with the page tool call running at that moment. The page `Command` in `@conciv/protocol/page` carries the `toolCallId` it runs for.
