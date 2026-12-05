---
'@conciv/app': patch
'@conciv/ui-kit-system': patch
'@conciv/ui-kit-chat': patch
---

Styles come from the preset alone: no class holds an arbitrary `[...]` value and no element sets a margin except to centre itself. Spacing is padding and the parent's gap. The preset names every value the kit used by hand (fonts, chat type steps, colours, radii, leading, tracking, and `touch:`/`pointer-fine:`/`data-open:` style variants). `pnpm conciv-publish check-uno-blocklist` and the `unocss/blocklist` lint keep it that way.
