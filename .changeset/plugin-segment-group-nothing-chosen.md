---
'@conciv/frontend-plugin-api': patch
'@conciv/app': patch
---

`ctx.ui.SegmentGroup` takes `null` as its `value`, the kit's own way of saying nothing is chosen, so a plugin whose state matches no segment says so instead of passing a sentinel string. `onChange` still only reports a segment's value, so existing handlers are unchanged: this widens what the prop accepts rather than changing what the handler receives.
