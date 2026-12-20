---
'@conciv/ui-kit-chat': patch
---

A streaming code block now unpins only when the reader actually scrolls it: a wheel, touch, key or pointer interaction on the viewport marks the next scroll as the reader's, instead of inferring a reader's scroll from a drop in `scrollTop` at an unchanged `scrollHeight`. Under load a growth the component had not yet measured could make its own write look like a reader scrolling up, and the block stopped following mid-reply with nothing to say why.
