---
'@conciv/ui-kit-system': patch
'@conciv/ui-kit-chat': patch
---

A menu's surface is rendered into the widget's layer instead of beside its trigger, so it paints
above everything around it. A thread row is positioned with a transform, which makes it a stacking
context, so an open menu could not rise above its own row: the message action bar's "..." menu
opened over the next turn and that turn's text was painted across it, which read as the message's
own words sitting in the menu as a row. Ark composes every menu as a portalled positioner, and the
kit already renders its dialogs, drawers and tooltips through the same layer.

The message action bar's menu is also denser now that it can be read: its rows take one optical step
less (`pad-optical-1.5`), its surface the same `p-1` every other list panel uses, and their icons the
`icon-lg` step, so an icon is as tall as the words beside it instead of two thirds of their line.
The row keeps its one-line box: the icon preflight gives the icon the block margin its step leaves
over, so a bigger icon never moves the line it sits on.
