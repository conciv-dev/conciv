---
'@conciv/ui-kit-tap': patch
---

Focusing the composer no longer takes focus back one animation frame later. TipTap's `focus` command also calls `view.focus()` on the next frame, so a click or Tab right after the panel opened (for example on the panel or a resize handle) lost its focus to the composer.
