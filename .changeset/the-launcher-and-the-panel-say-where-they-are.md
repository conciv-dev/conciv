---
'@conciv/app': patch
---

The launcher group and the panel's resize borders now say what a reader can see, so their tests no longer measure pixels. The group states the corner a pin put it in (`data-corner`), the window quarter it is drawn in (`data-quadrant`), which way its label grows (`data-label`) and where the open panel sits around it (`data-panel-side`) whether that panel is stacked above or below it or sits beside it (`data-panel-at`), whether the launcher itself is drawn as the drawer's foot or at its own spot (`data-launcher-at`), and whether a morph is still in flight (`data-morphing`), which the shell already computed and nothing could read. Each resize separator states `data-at` as `min` or `max` once its length has reached the end it can move to.
