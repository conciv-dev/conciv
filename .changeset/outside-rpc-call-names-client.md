---
'@conciv/backend-defaults': patch
---

An outside rpc tool call (`registry.invoke` from a hub client, as `conciv tools ... --tab`) runs as that hub client, like an MCP call: origin `hub`, its client name and harness session id. The page's acting notice names the client instead of "An agent", and a job the call starts belongs to that client.
