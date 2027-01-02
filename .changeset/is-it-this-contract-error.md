---
'@conciv/protocol': patch
'@conciv/client': patch
'@conciv/simulation': patch
'@conciv/app': patch
---

`@conciv/protocol` now answers "is this thrown value the contract error with this code?" once, beside the contract
that declares it. `isContractError(code, failure)` narrows to oRPC's `ORPCError` and compares its short code, which
is the check eleven call sites were writing by hand. It stays a class check on purpose: a local `EvlogError` carrying
the same short code is not a contract error, and reading a code alone would have accepted it.
