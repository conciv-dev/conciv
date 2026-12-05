---
'@conciv/backend-test-utils': patch
---

The `outside()` agent gains `execute(typescriptCode)`: it runs one outside `execute_typescript` call with the caller's code, as a real outside agent does, in node and browser mode.
