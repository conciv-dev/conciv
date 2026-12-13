---
'@conciv/frontend-plugin-api': patch
'@conciv/app': patch
---

A plugin cleanup that throws (a `mountRender` mount's cleanup, a `createKeyed` run, a cleanup a plugin registers) is logged and no longer stops the widget's teardown, so the widget's data, history and engine are still freed when it unmounts.
