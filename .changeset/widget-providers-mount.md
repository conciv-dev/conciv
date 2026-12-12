---
'@conciv/app': patch
'@conciv/react': patch
'@conciv/preact': patch
'@conciv/solid': patch
'@conciv/unplugin': patch
'@conciv/types': patch
'@conciv/plugin-ios': patch
'@conciv/client': patch
'@conciv/protocol': patch
---

The widget mounts as one Solid tree of providers, each creating what it owns and releasing it when the widget unmounts, with no Effect runtime in the mount path. `ConcivInit` no longer takes `engine`, `timings` or `logRedact` (the React, Preact and Solid components drop the `engine` prop with it), and the widget no longer redacts its own log lines; `mountConciv` now returns the handle it mounted. `@conciv/plugin-ios/builtins` returns the built-ins, grab provider and api base directly, with a `dispose` to stop the native service. `readLogRedact` is gone from `@conciv/types`, and the bundler plugins no longer pass a redaction setting to the widget. The opaque `Engine` type is gone from `@conciv/protocol/widget`. `@conciv/client` connections take an optional `log` for the plugin client they make.
