---
'@conciv/ui-kit-system': patch
'@conciv/ui-kit-chat': patch
'@conciv/app': patch
---

An icon button with a tooltip is one element again: TooltipIconButtonSlot no longer wraps its button in a span, it hands the child `triggerProps`, the tooltip trigger's props merged with the child's own trigger props, and a child that is also a menu, popover or button machine shares one trigger id with it. The tooltip's own focus, blur and pointer handling runs on the button, and it still stays closed when a closing menu or popover hands focus back, so one Escape then closes the panel. The Session options button now looks pressed while its popover is open. A caller's `onClick` on the composer's Add attachment button runs before the file picker opens, which `preventDefault` cancels.
