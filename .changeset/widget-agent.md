---
'@conciv/ui-kit-system': patch
'@conciv/app': patch
'@conciv/protocol': patch
'@conciv/backend-defaults': patch
---

The widget's own components join an agent layer ported from ui-sdk: every kit component registers itself, and agents
read and change the widget through the engine's `agent_snapshot`, `agent_act`, `agent_query` and `agent_history`
tools. Steps marked `data-agent-confirm` ask the person on the approval card, and a person's changes reach the chat
agent's next turn.
