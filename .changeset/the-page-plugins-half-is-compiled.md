---
'@conciv/frontend-plugin-api': patch
'@conciv/app': patch
---

The page plugin's hooks are compiled from its declaration like every other plugin's, instead of being hand-written in
the shape the compiler emits. Its declaration injects bippy's `instrument` directly — what has to be early is the
import that installs the devtools hook, not the call — so the emitted half carries that import and nothing else, and
the record protocol lives in one place again. `@conciv/frontend-plugin-api/vite` exports `emitPageHooks` for a plugin
the widget carries, which has no `experimental()` build of its own; `experimental()` runs the same function.
