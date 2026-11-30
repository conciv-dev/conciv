---
'@conciv/app': patch
'@conciv/ui-kit-chat': patch
---

Chat diagrams are drawn by pele instead of mermaid. Only the diagram type a reply uses is loaded, the diagram takes its colors and fonts from the chat theme and follows light and dark without being drawn again, and it lays itself out again when the pane changes width. A diagram pele cannot read still shows as its source. The widget no longer ships mermaid.
