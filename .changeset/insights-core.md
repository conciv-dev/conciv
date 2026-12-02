---
'@conciv/app': patch
'@conciv/frontend-plugin-api': patch
'@conciv/backend-defaults': patch
'@conciv/cli': patch
'@conciv/protocol': patch
'@conciv/client': patch
'@conciv/plugin-page': patch
'@conciv/ui-kit-chat': patch
'@conciv/ui-kit-system': patch
'@conciv/errors': patch
'@conciv/types': patch
---

Stored logs are now queryable and grouped through `logs.query` and `logs.attributes`, and the log level is saved per project and set in Settings. The engine stores its spans and runs alongside the logs, and the page plugin records page requests and web vitals together with the tool call that was running when they happened. A Go to link opens the chat at the message or tool call a log row belongs to, and the kit gains `Drawer` and `DataTable` components. `ctx.layout.settings('<page>.<setting>')` opens Settings at one setting, scrolls it into view and focuses its control (a choice at its chosen option, a shortcut by its command), and a plugin's `SettingsPage` receives the setting as `render({target})`. A plugin keeps a tab's state in the app's address with `ctx.router.search(tab, schema)` (typed by its schema, read reactively, written with push or replace, so a link or a reload opens the tab as it was and Back undoes a change), opens the chat at a message or tool call with `ctx.router.navigate({to: 'message', ...})`, and offers saved queries through the `QueryPreset` registry, whose items name the plugin that offered them (set by the app, not by the plugin). The app refuses a tab schema that names one of its own address keys (`SEARCH_KEY_RESERVED`). The kit's `TagsInput` takes the typed text as controlled (`inputValue`, `onInputValueChange`), a `delimiter` that may be `null` so only Enter adds a tag, and `suggestions` that drop from its input (picking one adds it as a tag, or calls `onSuggestionSelect`).

A plugin's tab can have pages (`ctx.router.pages(tab, pages)`), each a path segment of the tab's address, as Settings has its sections. A page may declare typed path params (`runs/$runId`), and the tab remembers the page it was left on. A plugin can mark a history entry it pushed and step back to it with `ctx.router.back()`. The kit's `Tabs` takes `orientation="vertical"` and `"responsive"` (a rail that turns horizontal in a narrow panel). The kit's `DataTable` gains column sizing and resizing, a dense size with a visible header, a header menu, sideways scroll, `onRowFocus`, `getRowId`, and rows and cells that stay mounted while their data changes. Also in the kit: `HoverCard` anchored to a point, `DateTime`, `ByteSize`, `SegmentGroup` sizes, a first paint for `VirtualList` before it measures, and a warn tone on `Chip`. `TagsInput` keeps its typed text through a re-render and shows suggestions as the user types. Plugins reach `Format` and `HoverCard` through the internal UI.

Every log text match ignores case and reads `%` and `_` as text: the `text` filter, CEL `contains`, `startsWith` and `endsWith`, and `conciv logs --grep`. `logs.setLevel` saves the level only for scope `all`; an engine-only or widget-only change is temporary. The Log level setting shows the level the engine runs at while none is saved. A "Redact logs" setting (General, under Log level; config `logRedact`, off by default) masks emails, tokens, card numbers and keys in the stored logs, the engine's and the widget's, and keeps a Vite deps `@scope` path whole; the rules are `redactLogEvent` from `@conciv/protocol/log-redact`. The page plugin logs a request that overlaps another one it already logged, and still logs a replayed request once. A span costs the stored-span processor nothing while the engine level stores no span.
