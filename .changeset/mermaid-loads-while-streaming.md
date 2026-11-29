---
'@conciv/ui-kit-chat': patch
---

A mermaid diagram starts loading its renderer while the reply that holds it is still streaming, so it draws sooner once the reply ends.
