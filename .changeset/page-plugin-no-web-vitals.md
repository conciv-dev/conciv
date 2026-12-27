---
'@conciv/app': patch
'@conciv/plugin-insights': patch
---

The page plugin no longer reports the host page's web vitals. `web-vitals` keeps its observers and listeners for the life of the page with no way to stop them, so every widget mount left another set behind; the page's requests are still logged. A log's details therefore have no Web vital section, and a `name`, `value` or `rating` data key shows in the Data tree like any other.
