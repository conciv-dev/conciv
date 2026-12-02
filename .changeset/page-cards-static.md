---
'@conciv/plugin-page': patch
---

The page tool, failed-tool and session cards are static imports, not Solid `lazy` parts, so a card disposed while its chunk loads no longer leaves the next one empty.
