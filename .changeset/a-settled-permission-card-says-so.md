---
'@conciv/ui-kit-chat': patch
---

A permission card that was already answered no longer presents itself as a live request. The card's group was named `Permission request` for its whole life, so between the person answering and the engine dropping the ask a settled record sat in the accessibility tree under the same name as a card still waiting for an answer, and a screen reader announced it as one. The name now follows the state: a waiting card stays `Permission request`, an answered one reads `Permission allowed` or `Permission denied`, matching the chip it shows. Nothing visible changed, and a settled card still takes no tab stop.
