---
'@conciv/backend-defaults': patch
---

The engine no longer aborts on Node 22 with `FATAL ERROR: v8::Module::IsGraphAsync must be used on an instantiated module` when it stops while a code mode worker is still starting. piscina loads its task with `require()` first, and Node 22 crashes when a worker is terminated inside a `require()` of an ES module. The pool's task is now a CommonJS file that loads the QuickJS worker with `import()`.
