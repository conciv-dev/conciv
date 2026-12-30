---
'@conciv/backend-defaults': patch
'@conciv/ui-kit-system': patch
'@conciv/protocol': patch
'@conciv/errors': patch
'@conciv/app': patch
---

A widget step the page asks a person about says so when the call that asked for it ends first. The engine used to
answer every such step with one sentence, "<action> on <ref> was cancelled.", for all three of its cases — the call
already dropped, the call stopped, the ask interrupted — with no code and no fix, and the widget rethrew it as a
plain error, so `agent_act` read it as an ordinary step failure and appended its retry advice: "Send it again with
the step after it, 2 steps in one call." A caller that had already sent every step in one call was told to do what
it had just done, and re-sending ends the same way, since what ended is the call itself.

The allow answer now carries `ended` with which of the three it was, the widget raises it as `agent.CALL_ENDED`,
and the step reads: the call that asked for it ended while the page was asking the person about it, so nobody
answered it, and the fix is to tell the person what the step does and ask them to make the change themselves. No
retry advice is appended to it. The widget also logs which case ended the call.
