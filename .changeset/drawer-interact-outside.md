---
'@conciv/ui-kit-system': patch
'@conciv/plugin-insights': patch
---

The ready-made Drawer passes `onInteractOutside` through, so a caller can keep it open for a chosen outside click. In Insights a click on another row while the details drawer is open now shows that row's details in one click instead of closing the drawer, and the drawer opens at half the height of the list it covers, not half the window.
