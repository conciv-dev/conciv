---
'@conciv/app': patch
'@conciv/ui-kit-chat': patch
---

Chat diagrams are drawn by pele instead of mermaid. Only the diagram type a reply uses is loaded, the diagram takes its colors and fonts from the chat theme and follows light and dark without being drawn again, and it is laid out twice, at its natural width and at a narrow width, with the panel's width picking which one shows. A diagram pele cannot read still shows as its source. The widget no longer ships mermaid.
