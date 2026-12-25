---
'@conciv/unplugin': patch
---

The dev server serves `/@conciv/prelude.js`, the prelude: a classic script, so it runs before every module script on the page, deferred or `async`, wherever its tag sits. It sets `window.__CONCIV_API_BASE__`, takes the magic-link code out of the URL before a host router can read it, and only then waits for `DOMContentLoaded` to `import()` the widget. There is one prelude for every path — `core/prelude.ts`, which the Next.js and webpack/rspack clients call and which is bundled on its own, with no external left in it, into the classic script the page loads. The page entries also stopped reading the log redaction through a zod schema, so `effect` and `zod` no longer enter a host's dev bundle to evaluate a branch that could never be taken.
