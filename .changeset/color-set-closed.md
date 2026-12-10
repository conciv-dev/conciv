---
'@conciv/app': minor
'@conciv/ui-kit-system': minor
---

The color token set is closed. The old color names are gone, the preset knows only the set's colors (no Tailwind palette, no `bg-white`), and its blocklist refuses `$` variable shorthand and `/NN` transparency on color utilities. The `conciv/no-color-literal` lint keeps hex, `rgb()`, `oklch()` and `color-mix()` values out of product source.
