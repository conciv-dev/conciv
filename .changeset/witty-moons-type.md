---
'@conciv/protocol': patch
'@conciv/app': patch
---

A simulated typing instruction can now say where it types: `ui.type` and `ui.press` take an optional `target` element, the way `ui.click` already does. A driver that names a target no longer has to send `ui.focus` first, so driving a widget inside an iframe no longer takes the reader's keyboard away from the page around it. Instructions that name no target keep going to whatever holds focus.
