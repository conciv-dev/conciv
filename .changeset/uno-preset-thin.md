---
'@conciv/app': patch
---

The widget's styles move out of the shared UnoCSS preset into the components that use them. The preset keeps only what two packages share: the theme on preset-wind4's own keys (type scale, radius, fonts, easing), antfu's color class names, named z-index layers, and the shared motion, optical spacing and focus shortcuts. Components write one-off values as arbitrary classes, and the blocklist now refuses `!` overrides and plain `z-<n>`.
