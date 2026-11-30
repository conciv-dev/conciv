---
'@conciv/errors': patch
'@conciv/types': patch
---

The site's copy buttons share one copy hook, so the `COPY_BUTTON_OUTSIDE_ROOT` site error is gone.

`@conciv/types/event-bus` declares `conciv:connection-changed` on `WindowEventMap`, so a host listening for the widget's connection state gets a typed `CustomEvent<WidgetConnectionChangedDetail>`.
