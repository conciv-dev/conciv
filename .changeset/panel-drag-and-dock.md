---
'@conciv/app': minor
'@conciv/ui-kit-system': minor
---

The chat panel moves by its header, resizes from its free corner as well as its free sides, and docks to the left or right edge of the window, from a drag of the launcher past that edge, from the new "Panel position" menu in the session header, or from the Position setting under General › Panel. On a phone the panel is a bottom sheet whose grabber resizes it, with the launcher floating over its foot. Where the launcher, the panel, the sheet and the dock were left, and the Alt+M magnetic mode, are saved per browser, and Advanced › Reset › "Position and size" puts them back to the defaults. The panel's minimum size is 22.5rem each way, and a resize drag stops there instead of closing the panel.

`@conciv/ui-kit-system` adds `FloatingPanel` and `useFloatingPanel`, Ark's floating panel with the kit's styles, driven by the agent tools like the other kit components.
