---
'@conciv/app': patch
---

A docked panel closing into its edge tab keeps its contents laid out at the drawer's size and shrinks them into the tab. Before, the panel collapsed to the tab's size at once and was scaled up from there, so its contents went blank and its border, and any bordered child, were drawn many times too thick for the length of the close.
