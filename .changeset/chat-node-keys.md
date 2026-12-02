---
'@conciv/ui-kit-chat': patch
---

A reply's parts keep their rows when the run ends and its parts are regrouped. A part node is keyed by its part's index in the turn, a group node by its group and first member, and a group that gains or loses leading members keeps the key it had. The reply text is no longer remounted at the end of a run, so it no longer comes up blank while its renderer loads.
