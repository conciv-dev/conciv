---
'@conciv/app': patch
---

The thread hands the virtualizer one snapshot of its turn keys, so a row's identity and the row count come from the same list and a row can never be keyed by its index — an index names a different message after older history is prepended.
