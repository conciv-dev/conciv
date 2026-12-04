---
'@conciv/cli': patch
---

Each `conciv` command's handler gets the router's typed, already validated model, so no command restates or re-parses its options, and an empty `plugin call` RPC id or method is refused as an argument error instead of an unexpected one.
