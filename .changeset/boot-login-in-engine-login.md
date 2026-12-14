---
'@conciv/app': patch
---

The boot login (the magic-link exchange and the refused-link move to `/login`) runs from `startBootLogin` in `engine-login.tsx`, called by the router right after it is created. Nothing changes for users.
