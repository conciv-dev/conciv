---
'@conciv/app': patch
---

Opening a session no longer scrolls the host page to the widget. The selected status bar tab is now scrolled into view inside the tab strip only; before, it scrolled every scrollable ancestor, so a docked widget lower on the page pulled the page down to itself when it opened.
