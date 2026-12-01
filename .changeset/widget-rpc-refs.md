---
'@conciv/app': patch
---

The `createConciv` handle reaches the mounted widget's APIs by ref: `conciv.rpc(Panel).open()` / `close()` / `toggle()` and `conciv.rpc(Engine).rebind(apiBase)`, with `Panel` and `Engine` exported from `@conciv/app`. Every call returns a promise. A call made while the widget starts waits until it is ready; a call before `mount()` or after `unmount()` rejects with "the widget is not mounted", and a call still waiting when the widget unmounts rejects with "the widget was unmounted". The handle's `open`, `close`, `toggle` and `rebind` fields are removed.
