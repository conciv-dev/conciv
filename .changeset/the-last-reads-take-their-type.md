---
'@conciv/app': patch
---

Three widget reads now take the type their wire already carries instead of parsing it back out of `unknown`. The drive
plugin subscribed to the shared event stream and re-parsed every `rpc.conciv.simulation.ui.call` payload against a
copy of the contract's own event schema; it now subscribes through the rpc definition, which types the payload, and
the answer it returns is the `UiState`, `SemanticSnapshot` or `boolean` the widget dom already produces rather than a
value re-read with `z.json()`. `rpcErrorCode` reads `code` off an `ORPCError` or an `EvlogError`, both of which type
it, in place of a schema that accepted any object with a string code. A refused send no longer smuggles its notice
tone through the error's `internal` bag: the catalog code carries it, since every refusal that has a message is a
warning and the only quiet refusals throw `SEND_SKIPPED`.
