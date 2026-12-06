---
'@conciv/errors': patch
'@conciv/app': patch
---

A redacted log masks an email address only where one stands on its own, so a file path such as `.vite/deps/@scope_pkg_n_@scope_other.js` reaches the stored logs intact while a real address is still replaced.
