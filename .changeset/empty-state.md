---
'@conciv/ui-kit-system': patch
'@conciv/frontend-plugin-api': patch
'@conciv/app': patch
'@conciv/plugin-whiteboard': patch
'@conciv/plugin-recorder': patch
'@conciv/plugin-test-runner': patch
---

Every "nothing here" place draws the same empty state. The kit gains `Empty` (shadcn's Empty: an icon tile, a title, a description and actions, centred in its space) and `DataList` and `Stat` (Chakra's anatomy on `<dl>`), and plugins draw it with `ctx.ui.Empty`. The whiteboard inbox, the recorder, the test runner and the chat pane's new session moved onto it.
