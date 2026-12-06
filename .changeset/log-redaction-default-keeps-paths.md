---
'@conciv/errors': patch
---

A logger that redacts by default, as the CLI, the bundler plugin and `conciv try` do under `NODE_ENV=production`, uses the same rules as the widget, so a file path stays intact and a real email address is still replaced.
