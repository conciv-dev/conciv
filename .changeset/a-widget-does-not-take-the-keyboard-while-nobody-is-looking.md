---
'@conciv/app': patch
---

A reader who scrolls past an embedded widget keeps their keyboard. Arrow keys and PageDown go on scrolling the page, because nothing inside a widget the reader is not in — a menu, a popover, a tooltip, a combobox or the terminal — may take focus on its own. A widget whose own page holds the keyboard is untouched: clicking or tabbing into it still focuses it, menus still take focus and still move through their items with the arrow keys, dialogs still open onto their content and hand focus back when they close, and a widget that reopens itself after a reload still lands the reader on the section they left.
