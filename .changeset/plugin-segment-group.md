---
'@conciv/frontend-plugin-api': patch
'@conciv/app': patch
---

The plugin ui offers the kit's SegmentGroup as `ctx.ui.SegmentGroup`, a controlled row of segments (`items` of `value`, `label` and an optional `icon`, plus `value`, `onChange`, `label` and `disabled`), so a plugin can draw a segmented choice with the kit's keyboard behaviour, indicator and focus ring.
