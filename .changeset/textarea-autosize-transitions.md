---
'@conciv/ui-kit-system': patch
---

`TextArea` autosize measures right on pages whose CSS transitions textarea padding or font size: the hidden measuring copy no longer transitions, so it no longer reports a row height of a few pixels and clamps the field short of its text. A `TextArea` also stops measuring itself, and calling `onHeightChange`, after it unmounts.
