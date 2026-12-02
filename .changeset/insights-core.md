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
---

Stored logs are now queryable and grouped through `logs.query` and `logs.attributes`, and the log level is saved per project and set in Settings. The engine stores its spans and runs alongside the logs, and the page plugin records page requests and web vitals together with the tool call that was running when they happened. A Go to link opens the chat at the message or tool call a log row belongs to, and the kit gains `Drawer` and `DataTable` components. `ctx.layout.settings('<page>.<setting>')` opens Settings at one setting, scrolls it into view and focuses its control (a choice at its chosen option, a shortcut by its command), and a plugin's `SettingsPage` receives the setting as `render({target})`.
