---
'@conciv/app': minor
'@conciv/ui-kit-system': minor
---

Colors now come from one closed set of tokens named with antfu's classes, a skin sets only the token values, and Storybook has a token page generated from the preset. The old color names are gone, the preset knows only the set's colors (no Tailwind palette, no `bg-white`), and its blocklist refuses `$` variable shorthand and `/NN` transparency on color utilities. The `conciv/no-color-literal` lint keeps hex, `rgb()`, `oklch()` and `color-mix()` values out of product source.
