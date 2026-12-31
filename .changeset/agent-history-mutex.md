---
'@conciv/app': patch
---

The widget now uses a mutex from es-toolkit to run agent history changes one at a time. Listing entries still
works while a change is in progress.
