---
'@conciv/app': patch
---

The settings header leaves out the "All projects" switch while a plugin's own settings page is open: a plugin page never reads that scope, so the switch said nothing about its settings.
