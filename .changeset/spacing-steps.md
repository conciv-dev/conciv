---
'@conciv/ui-kit-system': patch
'@conciv/ui-kit-chat': patch
'@conciv/ui-kit-chat-tools': patch
'@conciv/ui-kit-terminal': patch
'@conciv/frontend-plugin-api': patch
'@conciv/app': patch
'@conciv/mascot': patch
'@conciv/plugin-insights': patch
'@conciv/plugin-recorder': patch
'@conciv/plugin-tanstack': patch
'@conciv/plugin-test-runner': patch
'@conciv/plugin-try-it': patch
'@conciv/plugin-whiteboard': patch
---

Icons are as big as their text: every Lucide icon is `1em` square, and icons no longer carry a pixel size or a size class. The kit `Icon` and the plugin API's `ui.Icon` no longer take `size`.

Spacing and sizes use fewer numbers: every padding, gap, inset, translate, width and height that sat between two common steps moves to the nearest one, so a few paddings, gaps and popup widths shift by a pixel or a few.

The launcher's robot sits a little higher in its button, halfway between the whole drawing centred and its head centred; `robotSkin` gains `headFractions`, the head's top and bottom as fractions of the drawing, for that. The launcher's "Unauthorized" label holds its warning icon, which fades in as the label opens, and the corner badge fades where it rests.
