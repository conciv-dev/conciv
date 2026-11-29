---
'@conciv/react': patch
'@conciv/preact': patch
'@conciv/solid': patch
---

`ConcivWidget` passes every `createConciv` option to the widget, `engine` and `timings` included. Before, it kept only `apiBase`, `settings`, `plugins`, `grabProvider`, `engineToken` and `logLevel`, and dropped the rest without a word.
