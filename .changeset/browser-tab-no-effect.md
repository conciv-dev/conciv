---
'@conciv/app': patch
---

The widget's browser tab and the ui-agent history turn run without the Effect runtime: retries of the tab's state reports come from the engine link's own retry, and a dropped tab is opened again with a plain loop.
