---
'@conciv/backend-plugin-api': patch
'@conciv/unplugin': patch
'@conciv/types': patch
'@conciv/app': patch
---

The names a plugin's build writes are declared once, in `@conciv/types/plugin-layout`, and every path and specifier
is derived from them. They are split by consumer, because the consumers differ: the engine resolves `index.js`,
`rpc.js` and `plugin-experimental.cjs` from disk with no bundler involved, while the user's bundler reads the halves
through `@conciv/unplugin`. The halves the host page loads are now named for what they are - `page-half.js`, its
sibling `page-half-shared.js`, and `page-half.inline.js` for Next's pasted path - instead of `runtime-entry*.js`,
which said nothing in a plugin author's own `dist/`. A half's import of its sibling comes from the same declaration,
so one filename is no longer spelled twice.
