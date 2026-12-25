---
'@conciv/unplugin': patch
---

The dev server serves `/@conciv/prelude.js`, the prelude: a classic script, so it runs before every module script on the page, deferred or `async`, wherever its tag sits. Its text is self-contained, as a classic script must be — it sets `window.__CONCIV_API_BASE__`, takes the magic-link code out of the URL before a host router can read it, and only then waits for `DOMContentLoaded` to `import()` the widget. The webpack, rspack and Next.js page entries stopped reading the log redaction through a zod schema, so `effect` and `zod` no longer enter a host's dev bundle to evaluate a branch that could never be taken.
