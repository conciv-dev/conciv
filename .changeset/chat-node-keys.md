---
'@conciv/ui-kit-chat': patch
---

A reply's parts keep their rows when the run ends and its parts are regrouped. A part node is keyed by its part's index in the turn, a group node by its group and first member, and a regrouped group keeps a previous group's key only when it still holds the part that key names, so two groups never share a key. The reply text is no longer remounted at the end of a run, so it no longer comes up blank while its renderer loads.
