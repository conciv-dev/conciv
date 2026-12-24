---
'@conciv/types': patch
---

`@conciv/types/module-id` is the one parser for a bundler module id. `modulePath` takes the file from an id
and `moduleQuery` takes its query, each stopping at a `#` fragment, so a backend build and the bundler
plugin read an id the same way. Four copies disagreed before: two split on `[?#]` and two looked only for
`?`, so an id carrying a fragment parsed as a different file, and a query carrying one matched nothing.
