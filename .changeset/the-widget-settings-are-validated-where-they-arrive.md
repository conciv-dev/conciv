---
'@conciv/types': patch
'@conciv/app': patch
---

The settings a page gives the widget are validated where they arrive. `ConcivSettingsInit` was an interface with no
schema behind it, so both places that read it from a page — the `?settings=` query parameter the standalone widget
reads and the `conciv-widget` meta tag the bundler plugin writes — returned the parsed JSON as settings after nothing
but a "this is an object" check. Everything downstream then re-read each field as `unknown`.

`ConcivSettingsInitSchema` now declares that shape next to `WidgetConfigSchema`, which it extends, and the interface is
inferred from it instead of being written twice. `readSettingsInit` reads one of those strings and answers either the
validated settings or the reason it refused them, and both readers report that reason and start with the widget's
default settings instead of silently carrying on with an empty object. With the value validated at the edge, the
widget's own settings reader takes typed fields and its hand-written predicates are gone.
