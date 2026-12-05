---
'@conciv/app': patch
---

The plugin ui offers the kit's Tabs, as it offers Drawer and Collapsible, and its Tabs and Drawer parts take the kit component's own props, so a plugin can override a default such as `lazyMount` or `unmountOnExit`. The kit Drawer takes `trapFocus` (it follows `modal` unless set), and a plugin drawer keeps Tab inside it, contained or not.
