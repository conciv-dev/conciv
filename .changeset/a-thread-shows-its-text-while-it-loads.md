---
'@conciv/ui-kit-chat': patch
---

A thread shows its text while its renderers are still loading. The markdown body and the code views load as
their own chunks, and a styled `Thread` used to tell both of them to render nothing until those chunks
arrived — so a thread could open with toolbars, timestamps and no messages, scrollable and reporting itself
at the bottom, until the renderer landed. The thread no longer overrides that fallback: an unresolved reply
shows its raw text and an unresolved code block shows its unhighlighted code, each replaced by the rendered
version as soon as its chunk is there.
