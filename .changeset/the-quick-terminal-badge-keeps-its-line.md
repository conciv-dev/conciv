---
'@conciv/app': patch
---

The quick terminal's badge keeps its line. The `quick terminal` pill in the quick terminal's header sat in the
header's flex row with nothing holding its text together, so in a narrow panel the label wrapped and the pill grew to
two lines of text inside a shape drawn for one. The label now behaves like every other badge in the widget: one line,
and an ellipsis if the header really runs out of room, while the wordmark beside it and the pop-out, split and close
buttons after it keep their size.
