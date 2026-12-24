---
'@conciv/backend-plugin-api': patch
'@conciv/unplugin': patch
---

A definition the build finds by scanning a directory now gets the scrutiny one found in the build graph
already got. Two modules of one directory that both declare a plugin's `defineBundlerHook` fail the build
naming both, exactly as two in the graph do, instead of the first one in directory order silently deciding
what ships; the same holds across the packages a widget build scans for its built-in. And a widget build
that finds no built-in definition at all fails naming where it looked, rather than quietly emitting no
page halves and deleting the ones a previous build wrote — which is what a built-in whose definition moved
out of its `src`, or whose `package.json` its manifest stopped exporting, used to produce.

A plugin's page half is also injected once per file however many times a config names it, and the
identifier the injection binds can no longer collide with one the host module already declares: it takes
the next free name instead. A module that already imports the half keeps it, wherever in the module that
import sits.
