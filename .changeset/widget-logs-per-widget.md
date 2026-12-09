---
'@conciv/app': patch
'@conciv/client': patch
'@conciv/frontend-plugin-api': patch
'@conciv/backend-defaults': patch
'@conciv/react': patch
'@conciv/preact': patch
'@conciv/solid': patch
'@conciv/unplugin': patch
'@conciv/ui-kit-chat': patch
'@conciv/ui-kit-system': patch
'@conciv/solid-diffs': patch
'@conciv/solid-streamdown': patch
'@conciv/plugin-design': patch
'@conciv/plugin-recorder': patch
'@conciv/plugin-tanstack': patch
'@conciv/plugin-test-runner': patch
'@conciv/plugin-whiteboard': patch
'@conciv/errors': patch
---

Each widget on a page now has its own logger, and its lines reach the engine that widget is bound to. Before, every widget on the page shared one logger, so with two widgets on two engines the first widget's lines could land in the second engine, and a plugin's `Log` lines from its Effect runtime were not sent at all. A plugin's `ctx.log` and the `Log` in `createScopedRuntime` now both send to the widget's own engine, also after another widget on the page unmounts. The widget no longer masks its lines in the browser: the engine masks them with its own redaction setting, so `ConcivInit.logRedact` is gone. A line the engine cannot take is printed on the page console at `logLevel`. The UI kits and libraries no longer log: they hand a failure to their caller (`onSendError`, `onSteerError`, the styled `Composer`'s `onRemoveFailed`, `encodeAttachments`'s `unread` callback, `MarkdownProvider`'s `failed`, `Streamdown`'s `onViewFailed`, `createRegistry`'s `misnamed`), and `preloadCodeHighlighter` answers its load's promise. These failure callbacks are never skipped: `createRegistry({misnamed})`, `Streamdown`'s `onViewFailed`, `MarkdownProvider`'s `failed` and the composer's draft store (`draftStorage` is now `{storage, unread}`) are required, and a send or steer failure with no `onSendError` or `onSteerError` handler is rethrown. A registry exposes its `misnamed` handler, so `Trace`'s own registry forwards a misnamed agent mark to the registry above it (`useAgentRegistry` is exported from `@conciv/ui-kit-system/agent`); with none above it reports `MISNAMED_AGENT_MARK` (new in `@conciv/errors`). `@conciv/react`, `@conciv/preact` and `@conciv/solid` read a mount failure's level as `createConciv` does, and each page logger stamps its own service.
