---
'@conciv/ui-kit-system': patch
'@conciv/errors': patch
'@conciv/backend-defaults': patch
'@conciv/app': patch
---

Every error the widget agent's steps can end in now comes from its own `agent` error catalog (`agentErrors`, codes `agent.<NAME>`, like `agent.NOT_FOUND`), with a code, a status, a why and a fix, and the same message the agent read before. The four agent errors the `tool` catalog held (`MALFORMED`, `CALLBACK_THREW`, `OUTSIDE_CALL`, `ENGINE_SILENT`) moved there too. The agent tells a wrong guess, a missing component and an unanswered step apart by the error's code.
