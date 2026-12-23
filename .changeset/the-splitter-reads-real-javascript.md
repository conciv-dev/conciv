---
'@conciv/frontend-plugin-api': patch
---

The build that splits a plugin's `hooks` declaration lifts only what it can lift truthfully. The declaration says what
it registers and nothing else: its body is registration calls on the context, one call per statement, `ctx.inject`
takes a function written there, and `enforce` is a string, because the host page's bundler reads it out of the emitted
half. A conditional registration, a binding the declaration keeps to itself, a nested `ctx.inject` or a call that makes
the injected function now fails the build, naming the file and quoting what it found, instead of emitting a half that
runs what the author guarded, reaches a binding it does not carry, or throws at page load outside the guard.

The half it does emit carries every module binding the injected functions reach: a destructuring default, a computed
key, a binding read after a loop that declares the same name, a parameter default a body local shadowed, and a function
an `export {}` statement re-exported, all of which could be dropped or overwritten before. The plugin's engine id is
read off the `Plugin.define` a source beside the entry imports from `@conciv/backend-plugin-api`, so an unrelated
`define` in a sibling file cannot key the half any more, and an id the build cannot read as a literal fails the build.
A build that no longer declares `hooks` deletes both halves it wrote before, instead of leaving the last build's files
on disk for the host app to stage.
