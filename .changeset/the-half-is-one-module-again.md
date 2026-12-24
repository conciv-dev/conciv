---
'@conciv/backend-plugin-api': patch
'@conciv/types': patch
'@conciv/app': patch
---

The page half is one self-contained module again, built the way TanStack Start's client/server compiler builds an
environment's module: the `hooks` construct is rewritten in place to the injected functions and their install, and
only what those functions reach is retained, using babel's own scope rather than a hand-written binding map. The
sibling `page-half-shared.js` and the import of it are gone, so a half can no longer reference an immutable import
for a binding its injected function writes. Reach is computed from the injected function outward, so a module-level
call to an engine-only import no longer travels to the page, and TypeScript `enum` and runtime `namespace`
declarations the injected function reaches are now carried instead of silently dropped.
