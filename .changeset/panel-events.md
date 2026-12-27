---
'@conciv/app': minor
---

Hosts open, close and toggle the panel by dispatching `conciv:panel` on the element they mounted the widget on:
`el.dispatchEvent(new CustomEvent('conciv:panel', {detail: 'open'}))` (`'close'`, `'toggle'`). A command sent while
the widget mounts runs once it is ready. `ConcivHandle.rpc` and the `PanelDefinition` export are gone; the handle is
`{mount, unmount}`. The events the widget reports (`conciv:connection-changed`, `conciv:panel-toggled`,
`conciv:dock-reveal`) are now dispatched on the mount element, bubble to `window` (composed, so they leave a shadow root), and carry
the sending widget's id in `detail.widget`.
