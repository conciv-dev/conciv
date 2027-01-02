---
'@conciv/ui-kit-system': patch
'@conciv/app': patch
---

An agent-reachable action declares the arguments it takes beside the name that makes it reachable. `agent.actions`
takes a record of action name to a Standard Schema (or `null` for an action with nothing declared) as well as the
list of names it took before, the bridge validates an incoming step's arguments against that declaration before it
invokes the method, and a snapshot publishes each declared shape under `takes` next to the action's name. A step whose
arguments do not fit fails and names the shape it wanted, where before each action re-derived its own argument and
four of the five guards returned silently, so the method now takes an already-narrowed value and the launcher's
`dock`, `moveTo`, `pin`, `setOpen` and `setValue` signatures state what a caller really has to pass.
