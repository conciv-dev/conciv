---
'@conciv/backend-plugin-api': patch
'@conciv/unplugin': patch
'@conciv/types': patch
---

`ExperimentalOptions` is `{entry?, outFile?}` again. The widget's build finds the built-in page plugin by the
`conciv.builtin` flag its manifest already carries, reads that package's engine definition as source text rather than
importing it, and emits the three page halves beside itself. The lookup runs only in the package the hooks files
resolve the built-in from, and only when the build found no definition of its own, so a plugin author's build never
reaches it. That package's name is declared once in `@conciv/types/plugin-layout` and read by both the splitter and
the hooks files, replacing the hardcoded copy in `@conciv/unplugin`.
