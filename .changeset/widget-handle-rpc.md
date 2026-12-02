---
'@conciv/app': patch
'@conciv/protocol': patch
'@conciv/plugin-ios': patch
'@conciv/types': patch
'@conciv/errors': patch
---

The widget handle's API is an oRPC contract served by its own widget. `createConciv()` returns `{mount, unmount, rpc}`: `await conciv.rpc(Panel).open()` (also `close()` and `toggle()`) and `await conciv.rpc(Engine).rebind({apiBase})`, with `Panel` and `Engine` exported from `@conciv/app` and the contract in `@conciv/protocol/widget`. A call reaches only its own handle's widget, so two widgets on one page no longer act on each other's commands; it waits until the widget is interactive, rejects with `NOT_MOUNTED` before `mount()` and with `UNMOUNTED` after `unmount()`. The handle's `open`, `close`, `toggle` and `rebind` methods are gone, and so are the window event bus that carried them (`createEventBus`, `createEventBusClient`, `PANEL_PLUGIN_ID`, `PanelCommandEventMap` in `@conciv/types/event-bus`) and the `conciv:rebind` window event. `@conciv/plugin-ios`'s `builtins` now takes the handle's `rpc`.
