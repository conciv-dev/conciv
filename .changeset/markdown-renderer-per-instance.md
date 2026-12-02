---
'@conciv/ui-kit-chat': patch
'@conciv/plugin-page': patch
'@conciv/app': patch
---

Lazily loaded parts always render: the markdown renderer and the code and diff views each load per instance, so one that unmounts while its chunk is still loading no longer leaves every other one on the page empty. Once loaded, the widget keeps the module in its markdown provider, so later instances mount at once.
