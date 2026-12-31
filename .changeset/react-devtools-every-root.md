---
'@conciv/app': patch
---

The React tab reads every React root on the page, not only the first one it finds. A Next.js development page renders its own root and the Next dev overlay's, so whichever came first in the document decided what the panel showed; when the overlay won, the page's own components were missing from the tree.
