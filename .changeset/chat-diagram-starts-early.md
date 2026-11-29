---
'@conciv/app': patch
'@conciv/ui-kit-chat': patch
---

A reply that opens a mermaid diagram starts loading mermaid at once, alongside the markdown renderer, instead of after it; code block names and aliases come from the chat's own list of highlighted languages, so the chat no longer imports Shiki's index of every language.
