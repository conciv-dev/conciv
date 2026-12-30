---
'@conciv/app': patch
---

A widget takes no focus the page has not already given it. A reader scrolling past an embedded widget keeps their keyboard: arrow keys and PageDown go on scrolling the page, because a simulated click, a simulated focus instruction and a dialog opening no longer pull focus into a widget that nobody has touched. A reader who clicks into the widget still gives it focus, and from then on dialogs open onto their content and hand focus back when they close, exactly as before.
