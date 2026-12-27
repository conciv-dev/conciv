---
'@conciv/frontend-plugin-api': patch
---

`Ui.Menu` gained `variant` and `chevron`. A plugin's menu trigger could only be the ghost icon button or an outline button carrying its icon before its label, so a labelled trigger that reads as a menu was not reachable: `variant` takes the names `Ui.Button` already uses and `chevron` puts the host's chevron after the label. Both default to today's rendering, so no existing menu changes.
