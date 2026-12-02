---
'@conciv/plugin-page': patch
---

The page plugin takes a `root` option, a CSS selector. Its tools and the highlight inspector then work only inside the element it matches; when that element is a same-origin iframe, they act on the frame's document, and the route, reload, console and eval tools use the frame's window. A frame still loading is waited for briefly. The console of a frame root is captured from each load of the frame, reloads included. With no `root` the tools use the whole page, as before, and a `root` that matches nothing fails the tool with an error that names it. Set it from the host config with `plugins: [['conciv.page', {root: '#demo'}]]`.
