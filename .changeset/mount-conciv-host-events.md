---
'@conciv/app': patch
'@conciv/react': patch
'@conciv/preact': patch
'@conciv/solid': patch
'@conciv/unplugin': patch
'@conciv/plugin-ios': patch
'@conciv/types': patch
'@conciv/protocol': patch
'@conciv/errors': patch
---

`mountConciv(el, init)` mounts one widget on `el` and returns `{unmount}`; it replaces `createConciv` and its
`{mount, unmount, rpc}` handle. The old script-tag `mountConciv(init)` is now `startConciv(init)`, which returns
nothing. The host talks to the widget with events on `el`: `conciv:panel` with detail `'open'`, `'close'` or
`'toggle'`, and `conciv:engine` with detail `{apiBase}` (`PANEL_EVENT`, `ENGINE_EVENT`, `WidgetPanelDetail` and
`WidgetEngineDetail` in `@conciv/types/event-bus`); an event sent before the widget listens is dropped. The widget
dispatches `conciv:connection-changed`, `conciv:panel-toggled` and `conciv:dock-reveal` on `el`, bubbling and composed,
so `window` listeners still hear them. A failed mount (an invalid id, an engine conciv did not make) goes to
`reportError` and mounts nothing. `ConcivHandle`, `PanelDefinition`, `EngineDefinition` and `WidgetRpc` are gone from
`@conciv/app`, `WidgetApi` and its parts from `@conciv/protocol/widget`, and `widget.NOT_MOUNTED`, `widget.UNMOUNTED`,
`widget.MOUNT_FAILED` and `ios.WIDGET_COMMAND_FAILED` from the error catalogs. `@conciv/plugin-ios`'s `builtins` takes
the mount element.
