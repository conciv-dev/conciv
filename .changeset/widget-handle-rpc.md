---
'@conciv/app': patch
'@conciv/plugin-ios': patch
'@conciv/types': patch
'@conciv/protocol': patch
'@conciv/errors': patch
---

The widget handle reaches its own widget. `createConciv()` now returns `{mount, unmount, rpc}`: `rpc(Panel)` gives
`open()`, `close()` and `toggle()`, and `rpc(Engine)` gives `rebind({apiBase})` (`Panel` and `Engine` are exported
from `@conciv/app`, their interfaces from `@conciv/protocol/widget`). Each call returns a promise that waits while the
widget mounts, rejects `widget.NOT_MOUNTED` before `mount()`, and rejects `widget.UNMOUNTED` when `unmount()` comes
first; a rebind of a widget bound to no engine rejects `widget.NO_ENGINE_TO_REBIND`. Two widgets on one page no longer
act on each other's commands. The window command bus (`createEventBus`, `createEventBusClient`, `PANEL_PLUGIN_ID`,
`PanelCommandEventMap` in `@conciv/types/event-bus`) and the `conciv:rebind` event are gone; the events the widget
reports to its host stay. `@conciv/plugin-ios`'s `builtins` takes the handle's `rpc`, and a native pick closes the
panel before it starts.
