---
'@conciv/app': patch
---

The site status dot in the title bar is round again, and the bar's icons are as big as their controls. The dot's size stays relative to the line but lands on a whole pixel (`round(0.7lh, 1px)`), so it no longer rasterizes as a 14x15 capsule. The title bar's buttons and the icons inside the address bar, which carried the line height the icon steps read but set no step, now take `icon-lg` and `icon-xl`, and the plugin status icons take the same step as the bar icons. No slot or control changed size.
