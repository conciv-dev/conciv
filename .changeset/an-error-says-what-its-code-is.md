---
'@conciv/errors': patch
'@conciv/app': patch
---

`@conciv/errors` now answers "what is this thrown value's code?" once, for every producer, instead of leaving each
call site to invent the check. `errorCode(thrown)` returns a non-empty string `code` off any object that carries
one — an `EvlogError` from a catalog, oRPC's `ORPCError`, a plain `Error` that a stream processor assigned a
`chunk.code` onto, or a bare payload off the wire — and `undefined` otherwise. It sits beside `catalogError`, which
already answers the neighbouring question, and it needs no new dependency: a code is a property, not a class.

`errorMessage(thrown, fallback?)` answers the neighbouring question — "what did it say?" — the way seventy-odd
call sites were each answering it: an `Error`'s `message`, and for anything else `String(thrown)`, or the caller's own
text when it passed one.

The widget's `rpcErrorCode` is the first caller, and drops the private zod schema it used to parse a thrown value
with. It decides exactly what it decided before, including for a code-carrying value that is not an `Error`.
