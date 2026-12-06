---
'@conciv/ui-kit-system': patch
'@conciv/app': patch
---

Closing the Session options popover, or any menu or popover behind an icon button, with Escape no longer opens the button's tooltip when focus returns to it, so the next Escape closes the panel instead of a tooltip.
