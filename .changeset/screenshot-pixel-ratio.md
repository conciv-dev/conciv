---
'@conciv/protocol': minor
---

`page.screenshot` takes an optional `dpr`, between 1 and 3, as image pixels per CSS pixel. The default 1 keeps the image's coordinates the page's own; a higher ratio is for judging rendering detail, such as a retina asset, a hairline border or type at a small size, not layout. A capture that comes out too large to save still fails with `page.files_too_large`, whose fix line asks for a smaller screenshot.
