---
'@conciv/types': patch
'@conciv/app': patch
'@conciv/plugin-ios': patch
---

The handle calls its own widget: `open`, `close`, `toggle` and `rebind` go straight to the widget that handle mounted, with no event bus on the page and no `conciv:rebind` window event, so two widgets on one page (the dev widget and a site's own widget) no longer act on each other's commands. Each mounted widget gets its own instance id, and the panel and connection reports it dispatches on `window` carry it. `@conciv/types/event-bus` keeps only those event names and detail types; `createEventBus`, `createEventBusClient` and their handshake are gone.
