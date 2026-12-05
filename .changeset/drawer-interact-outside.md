---
'@conciv/ui-kit-system': patch
'@conciv/plugin-insights': patch
---

The ready-made Drawer passes `onInteractOutside` through, so a caller can keep it open for a chosen outside click. A contained Drawer's fractional snap points are fractions of its container, not of the window, and it follows the container when it resizes, open or closed; every open starts at the first snap point. In Insights a click on another row while the details drawer is open now shows that row's details in one click instead of closing the drawer, and the drawer opens at half the height of the list it covers. A contained, non-modal Drawer draws no backdrop, so the list it sits over keeps its own colour instead of turning dark. In Insights, focus moving into the details drawer (a click, Tab, or following a link to a session or a run) no longer scrolls the list up under the filters or shows the drawer at full height; it stays at half until the user drags it. The Insights section tabs' bottom border runs edge to edge, like the header divider above it.
