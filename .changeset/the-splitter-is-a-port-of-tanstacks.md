---
'@conciv/backend-plugin-api': patch
---

The halves the build emits are produced by a port of TanStack Router's code splitter: the engine module is parsed with
`@babel/core`, its definition and exports are unwrapped, the lifted hooks are appended, and
`babel-dead-code-elimination` sweeps everything the injected functions do not reach, with the shared sibling exported
the way `compileCodeSplitSharedRoute` does it. Import specifiers count as bindings the sibling re-exports, type-only
statements are dropped before the sweep so a type alias cannot hold a value import in the half, and a bare top-level
call no binding reaches is stripped. Every refusal keeps its wording, and the emitted halves are byte-identical to the
ones the previous analysis produced.
