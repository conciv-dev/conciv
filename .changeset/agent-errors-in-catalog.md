---
'@conciv/ui-kit-system': patch
'@conciv/errors': patch
---

Every error the widget agent's steps can end in now comes from the `tool` error catalog (`tool.ACT_*`), with a code, a status, a why and a fix, and the same message the agent read before. The agent tells a wrong guess, a missing component and an unanswered step apart by the error's code.
