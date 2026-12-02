---
'@conciv/errors': patch
'@conciv/cli': patch
'@conciv/app': patch
'@conciv/unplugin': patch
'@conciv/client': patch
'@conciv/try': patch
---

`@conciv/errors` has `startLogger(level, options)`, which sets up evlog at a log level (`off` turns it off) with the rest of evlog's options. The CLI, the page mount logger, the widget's log, the dev server's host log, the Next.js widget start and `conciv-try` all use it instead of their own copy.
