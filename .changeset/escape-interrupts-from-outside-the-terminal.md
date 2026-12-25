---
'@conciv/app': patch
---

Escape interrupts a busy CLI from anywhere in the widget, not only with focus inside the terminal. The interrupt listener was bound to the terminal surface, so pressing Escape from the Terminal tab or a toolbar button closed the chat instead of interrupting the run. It now listens at the widget root while the terminal's own panel is the visible one, so an Escape that belongs to a dialog, a popover or the composer is still theirs.
