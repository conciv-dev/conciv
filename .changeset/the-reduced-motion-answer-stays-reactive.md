---
'@conciv/ui-kit-system': patch
---

`prefersReducedMotion()` answers from a signal again, so a component that reads it inside a memo or uses it as
a reactive timer delay follows the OS preference when it changes. It keeps the one listener and no reactive
root: a single `matchMedia` listener writes a signal, created the first time the question is asked.
