---
'@conciv/ui-kit-system': patch
---

A menu's surface is rendered into the widget's layer instead of beside its trigger, so it paints
above everything around it. A thread row is positioned with a transform, which makes it a stacking
context, so an open menu could not rise above its own row: the message action bar's "..." menu
opened over the next turn and that turn's text was painted across it, which read as the message's
own words sitting in the menu as a row. Ark composes every menu as a portalled positioner, and the
kit already renders its dialogs, drawers and tooltips through the same layer.
