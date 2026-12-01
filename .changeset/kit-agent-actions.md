---
'@conciv/app': patch
'@conciv/ui-kit-system': patch
---

The ui-kit's components declare what an agent can do with them. Inside an `AgentProvider` (the widget provides one per mount), Select, Combobox, Tabs, Dialog, Popover, Switch, Checkbox, Editable, Menu, Button and TextField register into a per-widget registry with their kind, accessible name, state, items and actions; `snapshot`, `act` and `subscribe` read them, call their actions and report every change with who made it (`agent`, or the zag event a person's input sent). A component rendered by a plugin carries that plugin's id as its owner.
