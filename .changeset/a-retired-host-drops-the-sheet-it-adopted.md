---
'@conciv/app': patch
---

A widget host now gives back the stylesheet it adopted. `PageHostProvider` set the shared widget sheet on its shadow root and never took it off, so the one module-level `CSSStyleSheet` kept every retired root in its adopter list for the life of the page. The provider drops its own sheet on cleanup and leaves any other sheet on the root alone, the same way a plugin's sheet already comes off.
