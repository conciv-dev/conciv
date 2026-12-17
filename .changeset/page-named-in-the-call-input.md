---
'@conciv/protocol': patch
'@conciv/backend-defaults': patch
'@conciv/cli': patch
---

An outside caller now names the page it acts on in the call's own input: `registry.invoke` takes an optional `tabId`, as the MCP tools and `conciv --tab` already name it, and the engine runs the tool on that page. The `x-conciv-browser-tab-id` header means only "the page this call comes from", so a hub-origin call that carries it is refused with BAD_REQUEST naming the `tabId` input, and the CLI sends `--tab` in the input instead of the header.
