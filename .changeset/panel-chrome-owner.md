---
'@conciv/app': patch
---

The widget works out which screen shows once: each shell-relevant route names its screen in `beforeLoad` and the panel chrome provider reads the innermost match that does, in place of the root's thirteen route matchers.
