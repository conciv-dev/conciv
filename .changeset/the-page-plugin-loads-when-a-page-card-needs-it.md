---
'@conciv/app': patch
---

The page plugin's window part now loads as its own chunk instead of riding in the widget's first payload. Its setup reaches page operations, the simulator, card rendering and `js-beautify`, and all of it was pulled in statically by the built-in list, even on a page that never shows a page card. The built-in now declares only what has to be there before the host page's own code runs — `enforce: 'pre'` and the `beforeRegister` that installs the React bridge — and names the setup as a `windowEntry` the host loads the same way it already loads every other lazily-entered built-in. The plugin was already in the startup gate's pending set, so the thread already waits for it to settle before it renders its first tool card, and a page card still renders as the pending card and never as a generic one.
