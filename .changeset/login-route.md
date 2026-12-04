---
'@conciv/app': patch
'@conciv/ui-kit-system': patch
'@conciv/errors': patch
---

The widget signs in on a login page (`/panel/login`) instead of a dialog: the session routes sit behind one guard that reads the trust status from the query cache, and the login page leaves for the page that asked for it once the browser is trusted. The kit `PinInput` takes a controlled `value`, gains `autoFocus`, hands `onValueComplete` a `clear` that empties the boxes and focuses the first, and accepts a pasted code with spaces or line breaks around it.
