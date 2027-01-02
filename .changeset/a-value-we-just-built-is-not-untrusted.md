---
'@conciv/ui-kit-chat': patch
'@conciv/types': patch
---

Two schema applications that were not validating anything are gone.

A chat event definition's `create` no longer re-parses the value it is handed. `create` takes `z.input<Schema>`, so
the value is already typed by the caller, and every event this repo defines is a plain object schema with no
default, coercion or transform — `z.input` and `z.output` are the same type for all of them. The parse therefore
validated our own typed value on the way out of a constructor and deep-copied it, while the read side
(`parse`/`read`) still validates what actually arrives over the wire, which is where the check belongs.

`BasicTool`'s trigger guard asks whether a value is a `TriggerTitle` rather than a rendered element. It built a
`z.object({title: z.string()})` on every call to answer that, allocating a schema and cloning the value when it
matched. It now narrows the real prop union with `typeof`, `instanceof Node` and `'title' in value`, and its
parameter is that union instead of `unknown`, so the guard no longer claims to narrow anything it was not given.
