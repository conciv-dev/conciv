---
'@conciv/app': patch
---

Switching the session view tab no longer scrolls the page the widget is embedded in. The tab strip's reveal called `scrollIntoView`, which by default scrolls every scrollable ancestor of the element — and across a frame boundary that chain continues into the embedding document, so each boot dragged the host page down by however far the iframe sat from being fully visible. The reveal now scrolls the strip's own viewport directly, by the amount of the tab that is hidden past either edge and no more, so it cannot reach outside the widget on any engine.
