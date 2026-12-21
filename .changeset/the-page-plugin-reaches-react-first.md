---
'@conciv/app': patch
'@conciv/unplugin': patch
---

The page plugin's React bridge now installs its hook before React looks for one, so overriding a prop, state, a hook
or context of a live component works instead of answering that the React build does not support it. What has to be
first is the import that installs the hook, not any call, so the half the page loads is that import and nothing else: it ships
as one guarded file of 6 kB beside the widget, with the page error catalog left behind in the widget where it belongs.
It records itself under the plugin's id like every other plugin's hooks, so the app skips the second call and reports what
the guard caught. A plugin configured as a folder rather than a package is covered too: its own folder is where its
half the page loads is looked for, instead of whatever manifest lies above it.
