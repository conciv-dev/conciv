---
'@conciv/types': patch
'@conciv/ui-kit-system': patch
'@conciv/client': patch
'@conciv/app': patch
---

A user preference is declared once, in a file for its area, and read by key. `@conciv/types` holds the declarations and derives the key union, the key guard, the layer decode and each key's type from them; `@conciv/client` reads a key out of ordered layers with `latest`; the widget decodes each layer once and asks for the field it needs.
