---
'@conciv/errors': patch
---

A dev server whose `@conciv/unplugin` dist carries no `core/prelude.iife.js` now fails with `PRELUDE_BUNDLE_NOT_BUILT`, naming the file it looked for, instead of an `ENOENT` thrown through the bundler from the middle of a page load.
