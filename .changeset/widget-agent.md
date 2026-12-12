---
'@conciv/ui-kit-system': patch
'@conciv/app': patch
'@conciv/protocol': patch
'@conciv/backend-defaults': patch
'@conciv/types': patch
'@conciv/ui-kit-chat': patch
'@conciv/ui-kit-tap': patch
'@conciv/errors': patch
---

The widget's own components join an agent layer ported from ui-sdk: every kit component registers itself, and agents
read and change the widget through the engine's `widget_snapshot`, `widget_act`, `widget_query` and `widget_history`
tools. Steps marked `data-agent-confirm` ask the person on the approval card, and a person's changes reach the chat
agent's next turn.

The agent sees ui-sdk's component and action names, with `PasswordInput`, `CheckboxGroup` and `TextArea` as ui-sdk's
components. Change details carry `canceled` and `event`, and commit callbacks get `{reason, source, event?}`. A throw
from an app's change callback fails the agent's step. A message the agent submits through the composer shows "Sent by
the agent" on its prompt row, and Stop marks the calls it ended as cancelled in the trace.
