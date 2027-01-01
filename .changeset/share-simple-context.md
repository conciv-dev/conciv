---
'@conciv/frontend-plugin-api': patch
'@conciv/ui-kit-system': patch
---

Share the Solid context helper between the plugin API and the layer stack. Plugins keep their existing import, and standalone positioners still render without a layer stack provider.
