---
'@conciv/cli': patch
---

In a terminal a failed `conciv` command prints its error, code, why and fix as evlog renders them on stderr, while `--json` and piped output keep the one-line JSON envelope.
