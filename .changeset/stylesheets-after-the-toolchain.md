---
'@conciv/unplugin': patch
---

A plugin's bundler transform now sees a stylesheet after the toolchain has generated it: conciv observes CSS modules in Vite's normal stage instead of `pre`, so a plugin reading a project's CSS no longer depends on whether `conciv()` is listed before or after Tailwind, UnoCSS or another generator that also runs at `pre`.
