---
'@conciv/backend-defaults': patch
---

A reply comes back from history in the order it streamed. A tool call that the agent's program makes inside `execute_typescript` is stored between the program's call and its result, where it showed live, instead of after the program's result, so the chat's parts no longer move when the client swaps the live reply for the stored one.
