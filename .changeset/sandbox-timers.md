---
'@conciv/backend-defaults': patch
---

Scripts run by `execute_typescript` can use `setTimeout`, `clearTimeout`, `setInterval` and `clearInterval`; a timer never outlives the script's time limit.
