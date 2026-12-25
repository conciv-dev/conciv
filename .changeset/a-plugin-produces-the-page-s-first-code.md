---
'@conciv/backend-plugin-api': patch
'@conciv/frontend-plugin-api': patch
'@conciv/unplugin': patch
'@conciv/errors': patch
'@conciv/backend': patch
'@conciv/app': patch
---

A plugin can now produce the code that runs before the host framework. Its **engine** definition takes `prelude`, a
function that runs in Node, in the bundler, at config time, and returns text, plus `enforce` to order it; `setup`
(`effect` on the Effect definition) became optional, so a plugin that is only a producer writes no empty one.
`@conciv/unplugin` resolves each plugin the config names, imports its engine entry, calls the producer, orders the
texts `pre` then unset then `post`, and concatenates them into the served `/@conciv/prelude.js`, into the webpack and
rspack client, and into Next through an alias the Next client entry calls before it starts the widget. Returned text
that carries an `import` statement, an `import()` of a bare specifier, or anything that does not parse fails the build
naming the plugin, on every bundler, so one producer's text runs everywhere rather than on some.

`beforeRegister` is gone from `@conciv/frontend-plugin-api`, with `enforce` beside it. It promised code "before the
host page's own code reads them" and could not deliver it: it fired from the widget's plugin host, long after the host
framework booted. The page plugin's React devtools hook, its one real user, is now its `prelude` and really does
precede `react-dom`.
