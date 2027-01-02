---
'@conciv/app': patch
---

A refused send carries only what is read. `SendVerdict` wrote a `tone` on every refusal and nothing read it since the
refusal's tone became the catalog code it is raised with: a refusal with no message is the quiet one, and a refusal
with a message warns. The field is gone from the type and from its six construction sites, so a verdict cannot claim a
tone that the notice never shows.
