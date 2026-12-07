---
'@conciv/unplugin': patch
'@conciv/client': patch
---

On a Next.js page whose hydration is slow (a dev server still compiling), a magic-link sign-in no longer leaves `#conciv_otp=…` in the URL. Next reads the URL when it creates its router, before the widget signs in, and only adopts outside URL changes once it has hydrated, so a sign-in that finished in between had the code written back by Next's first commit. The widget's start script now takes the code out of the URL before Next creates its router, and the widget signs in with it from there.
