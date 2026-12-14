---
'@conciv/app': patch
---

The widget is one app: its login is a plain `useLogin()` hook, the engine provider owns servers mode and binding, and the router reads everything from the providers. A plugin the page passes under a built-in's id, or under the id of an earlier plugin, is now skipped (shown as not loaded in Settings › Plugins, or logged) instead of failing the mount.
