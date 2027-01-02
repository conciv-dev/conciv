---
'@conciv/cli': patch
---

The hub's `list_tabs` MCP tool declares the listing it answers: the tabs, the dev servers it reached, the ones it
could not, and the guidance it adds. The listing is stated once in zod and both the TypeScript type and the tool's
advertised `outputSchema` come from that statement. The rows stay permissive, because the hub forwards rows a dev
server of any version answered rather than producing them itself.
