---
'@conciv/app': patch
'@conciv/ui-kit-system': patch
---

The login dialog says "Authorizing…" while it checks a code, with the code boxes and "Send a new code" disabled until the answer comes. After a wrong or expired code, a failed check or a new code, focus goes back to the first code box, so you can type again without clicking. `PinInput` takes `disabled`, and its controls gain `focus`, also handed out through `onReady`.
