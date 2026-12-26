---
'@conciv/app': patch
'@conciv/frontend-plugin-api': patch
---

Six things the widget started no longer outlive the widget. A tab claim cancelled while it waits for its lock saves no id, so a host that mounts and unmounts quickly, such as React StrictMode, leaves the stored tab id alone. The startup sweep of local drafts stops at unmount instead of asking the engine about one more session and deleting the row when a late `hidden` reply lands. A draft mutation that resumes after the cache is cleared no longer writes an entry back into it, and a draft save queued behind another one now settles when the provider ends rather than leaving the pane's final flush waiting forever. The widget's first route load is dropped at unmount, so a transaction whose lazy chunk resolves afterwards stops instead of publishing into a router nobody renders. And a plugin's keyed run whose cleanup throws now loses only that cleanup: every other cleanup of that run still
runs, including one a child of the run appends to it while the run is already ending, which the guard that wraps the
run's cleanups walked past before it existed.
