---
'@conciv/ui-kit-system': patch
'@conciv/app': patch
---

A confirm region can name the steps it covers, and typing in conciv's own composer no longer needs a person.

`data-agent-confirm="<sentence>"` marked everything inside it as needing the person, so the wrapper around the
composer's editor made `setValue` ask with the sentence "Sends this message as you" — a sentence about sending, on a
step that sends nothing. An agent could not type a message at all without an answer to that ask, while the step it
was really about, the submit, asked with the same words.

A region may now carry `data-agent-confirm-on="<actions>"` beside its sentence, space separated, and then asks only
for the actions it names; a region without it asks for every step, as before. The composer's editor carries
`data-agent-confirm-on="submit"`, so an agent types and clears the draft on its own and the person is asked about
the send. Send and the starter prompts keep their blanket mark: every step on them is a press that sends. A step's
ask walks outward past a region that does not cover it, so an inner scoped region never weakens an outer one, and in
development a `data-agent-confirm-on` with no `data-agent-confirm` on the same element reports itself.
