---
'@conciv/app': minor
'@conciv/ui-kit-system': minor
---

The chat panel moves by its header, resizes from its free corner as well as its free sides, and docks to the left or right edge of the window, from a drag of the launcher past that edge, from the new "Panel position" menu in the session header, or from the Position setting under General › Panel. On a phone the panel is a bottom sheet whose grabber resizes it, with the launcher floating over its foot. Where the launcher, the panel, the sheet and the dock were left, and the Alt+M magnetic mode, are saved per browser, and Advanced › Reset › "Position and size" puts them back to the defaults. The panel's minimum size is 22.5rem each way, and a resize drag stops there instead of closing the panel.

The header shows a grip and a grab cursor where it can be dragged. A docked panel comes out with a spring: a short pull springs it back, and a longer one carries it out with the point you grabbed on the header kept under the pointer. On a docked panel's foot only the mascot is a button; a pull from the foot drags the mascot out, and the panel follows it. A docked panel closes by sliding out through its edge, and the mascot stays in the dock's bottom corner, where a click opens the panel docked again. Tucking the launcher into an edge while the panel is open closes the panel. The Position setting offers docking only where docking is possible. Agents can see the panel and resize it.

`@conciv/ui-kit-system` adds `FloatingPanel` and `useFloatingPanel`, Ark's floating panel with the kit's styles, driven by the agent tools like the other kit components.
