---
'@conciv/ui-kit-system': patch
---

The hover card sizes from its content with CSS and glides between triggers with a measured animation started by the trigger change, so no observer callback resizes what floating-ui watches.

A hover card that moves to another trigger while open restarts its positioning for the new trigger, so floating-ui never swaps its observers inside its own resize callback. A caller that controls `triggerValue` gets the same restart when it changes the value.

Menus no longer fit the viewport through floating-ui's measured available height. Their content is capped by the viewport height alone and scrolls when taller, so a menu's size never depends on where it is placed, and a menu that does not fit below its trigger flips above it.
