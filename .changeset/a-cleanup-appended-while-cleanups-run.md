---
'@conciv/frontend-plugin-api': patch
---

A cleanup a keyed run's own cleanup registers while that run is ending now runs. Solid walks an owner's cleanups backwards from the last index, so a callback appended to an owner whose loop is already running sits past the point the loop will ever reach and was never called: a listener or subscription handed to such a callback outlived the run that owned it. `createKeyed` now runs a cleanup appended during its own disposal at once, in the guard that already reports what a cleanup throws.
