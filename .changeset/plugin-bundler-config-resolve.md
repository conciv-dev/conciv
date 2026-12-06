---
'@conciv/backend-plugin-api': patch
---

`ctx.bundler` gains `config()` and `resolve(spec, importer?)`, Effect and Promise style: a plugin reads the attached dev server's config (its `base` among it) and resolves an import specifier as the dev server would. Both fail with `BUNDLER_UNAVAILABLE` when no dev server is attached.
