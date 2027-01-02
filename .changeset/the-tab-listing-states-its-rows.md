---
'@conciv/protocol': patch
'@conciv/backend-defaults': patch
---

The engine's `list_tabs` MCP tool declares the shape it answers. The tab rows and the server row are stated once, in
zod, in `@conciv/protocol`; the engine derives its row types from that statement and advertises it as the tool's
`outputSchema`, so a client reads the shape from the declaration instead of guessing it from the text.
