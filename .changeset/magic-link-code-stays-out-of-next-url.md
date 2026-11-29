---
'@conciv/client': patch
---

After a magic-link sign-in on a Next.js page, the login code no longer comes back into the URL. The widget removed `#conciv_otp=…` with Next's own history state, which Next treats as its own call and does not sync into its router, so the next router update (a refresh, a dev rebuild) wrote the code back. The widget now removes it as an outside URL change, which Next adopts; other routers keep their history state.
