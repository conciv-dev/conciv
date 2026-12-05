---
'@conciv/ui-kit-system': patch
'@conciv/plugin-insights': patch
---

The ready-made Drawer takes `actions`, controls shown on the header's one row before the close button. A contained, non-modal Drawer's backdrop no longer takes clicks, so a click on the list under it reaches the list (an outside click still closes the drawer). Insights moves its back step, Previous, Next and More actions into that header row, and the details title no longer shows a focus ring when the drawer opens.
