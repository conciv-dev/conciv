---
'@conciv/ui-kit-chat': patch
'@conciv/plugin-page': patch
'@conciv/app': patch
---

Lazily loaded parts always render: the markdown renderer, the code and diff views, the page tool and session cards, and the terminal panel and surface each load per instance, so one that unmounts while its chunk is still loading no longer leaves every other one on the page empty. Once loaded, the widget keeps the module (in its markdown provider, or for a plugin in the widget's query cache), so later instances mount at once.
