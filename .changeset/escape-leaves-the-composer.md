---
'@conciv/app': patch
'@conciv/ui-kit-tap': patch
---

Escape in the composer closes the panel again in the built widget: the editor no longer marks a bare Escape as handled, so the panel's Escape handler sees it. An open trigger menu still takes Escape first.
