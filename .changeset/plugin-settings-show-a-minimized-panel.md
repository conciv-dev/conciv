---
'@conciv/app': patch
---

A settings page a plugin opens now shows the panel even when the widget was minimized on a settings screen. From inside settings the navigation preserved the current address wholesale, which meant it inherited the minimized state and the requested page never came up; it now preserves the same search and asks for an open panel, as the navigation from any other screen already did.
