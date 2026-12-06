---
'@conciv/app': patch
'@conciv/frontend-plugin-api': patch
---

A checkbox row of the plugin Menu takes `closeOnSelect`: with `false` the menu stays open when the row is picked, so several rows can be turned on or off in one visit. Without it the menu closes on a pick, as before.
