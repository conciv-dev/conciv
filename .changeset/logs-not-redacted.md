---
'@conciv/errors': patch
'@conciv/app': patch
---

conciv logs are no longer redacted: conciv is a devtool, so the widget, CLI, bundler plugin and `conciv try` logs keep file paths, email addresses and every other value as written.
