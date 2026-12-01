---
'@conciv/ui-kit-chat': patch
'@conciv/app': patch
---

Chat diagrams lay out with mermaid's built-in dagre layout instead of its default ELK, so the first diagram no longer downloads elkjs (about 1.6 MB).
