---
'@conciv/backend-plugin-api': patch
'@conciv/backend-app-api': patch
'@conciv/backend-defaults': patch
---

A plugin handles events with `ctx.event.on(types, handle)`, in the Effect and the promise plugin APIs. It runs for as long as the plugin runs and handles each event in its own log unit named `<plugin id>.<event type>`: the handler's lines land on that event, and a handler that fails logs the failure there while the next event is still handled. A plugin's `unit(action)` now opens a real unit named `<plugin id>.<action>`; before, it ran the effect with no unit. An error logged with a cause keeps its sentence: the stored error is the sentence with the original failure as its cause. A kept event stores no line below the engine's level. A callback that runs after the unit that registered it ended logs on a unit of its own instead of losing its line. Two wakes of one session's inbox no longer start two runs at once: a wake that comes while an inbox run is starting or running is handled after that run ends.
