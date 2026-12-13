---
'@conciv/ui-kit-chat': patch
'@conciv/ui-kit-chat-tools': patch
---

Every code block in a chat (a reply's, tool output, file reads, search results, diffs, a tool card's script) scrolls inside its capped height with the browser's own scrollbar, instead of showing "N more lines". A block taller than its cap shows how many lines it has in its header. While a reply streams, its code block follows the newest line until you scroll up inside it.
