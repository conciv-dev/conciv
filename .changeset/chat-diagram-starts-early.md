---
'@conciv/app': patch
'@conciv/ui-kit-chat': patch
'@conciv/solid-diffs': patch
---

A reply that opens a mermaid diagram starts loading the diagram renderer at once, alongside the markdown renderer, instead of after it. The chat no longer imports Shiki's index of every language: the highlighted languages and their aliases are the chat's own list, and a finished code block in any other language is highlighted and named through @pierre/diffs' own language table.
