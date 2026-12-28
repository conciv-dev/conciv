---
'@conciv/app': patch
---

The table of modules a plugin may `require()` is its own bundle output now, fetched the first time a plugin is loaded instead of riding in the widget's first-paint graph. The table namespace-imports `effect`, which keeps every export of the barrel live and stopped tree-shaking from cutting into the parts the widget itself never calls; the table now reaches those parts through effect's per-module subpaths, so the widget's own imports shake as they did before and the rest travels with the table. The widget's eager graph loses 517 KB, the playground shell's 516 KB, and a plugin sees the same modules it always did.
