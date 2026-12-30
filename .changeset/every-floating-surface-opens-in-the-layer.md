---
'@conciv/ui-kit-system': patch
'@conciv/app': patch
---

Every floating surface in the kit opens in the widget's layer, not beside its trigger. A menu already
did; a popover, a select, a combobox, a hover card and a colour picker did not, so any of them opened
inside a thread row, whose `transform` makes it a stacking context no `z-index` can leave: the next
turn painted across the open surface. `Select` and `Combobox` re-exported Ark's own positioner, so
nothing in the kit stood between a caller and the defect; each namespace now carries its own
`Positioner` part and every call site gets the layer without changing. A surface keeps its box and
its placement; only its paint order changes.

One wrapper does the portalling, so the next surface added to the kit cannot forget it: a namespace's
`Positioner` part is that wrapper applied to its Ark component, and no file repeats the portal by hand.
`FloatingPanel` was the last namespace without the part, so a panel opened inside whatever box held it
and a story had to portal it by hand; it has the part now, and the hand-rolled portal is gone. Lint
holds the line with nothing excused from it: rendering Ark's own positioner is an error, and one file
renders it. The three surfaces that portal their own layer take the same wrapper without the portal —
a dialog, whose backdrop and positioner travel as one subtree so a plugin can redirect both, a drawer,
which stays in its box when it is contained, and the tooltip provider, which portals one root for every
tooltip on the page. Each keeps the class merge and places itself, so no surface moves and no file asks
lint to look away.

The layer is now a place the widget owns rather than the page's body. Mounted in a shadow root it
already was; mounted into a page it is the widget's own root, so a surface sits above whatever the
widget sits above and a click inside one is a click inside the widget — with "Close on outside
click" on, choosing from a dropdown no longer closed the panel.

A click inside one is a click inside the widget; so is focus inside one. The panel's focus trap read
focus inside a layered surface as focus taken by the host page, so opening a dropdown switched the
trap off and closing it switched the trap back on — and arming the trap puts focus in the composer.
It now counts the layer as the panel's own place, so a surface keeps focus while it is open and the
composer is left alone when it closes.

Which place that is only the host provider knows, and it told only the page-mounted path. Mounted in
a shadow root — how the widget mounts in a host page — nothing named the layer, so the four focus
predicates still read a surface's focus as the host page's: an armed trap pulled focus out of an open
menu on the first Tab, and the keyboard could not reach the menu's own items. The shadow root is now
the layer there, and the trap keeps its host element, so focus inside a surface is the panel's own in
every host kind.

The panel is not the only trap the widget arms. A plugin's page overlay has its own, and nothing told
it about the layer either, so a plugin's floating surface lost the focus the widget used to give it:
the field a plugin marks `autofocus` was found by scanning the trap's own box, and a layered surface
is no longer in that box, so a comment popover opened with nothing focused and the user had to click
before typing; a surface that did focus its own field had that focus pulled straight back to the pin
that opened it, because the trap read the layer as somewhere else on the page. The plugin overlay's
trap now counts the layer as its own in both senses — it looks there for the field to focus first, and
it leaves focus alone once a surface holds it.

The layer is the widget's own place, but it was not a themed one. It is a sibling of the element that
carries the colour scheme and the skin, so with the terminal skin chosen a dropdown opened in the
default skin: the conciv red where the panel reads green, rounded corners where the panel is square,
and the panel's font nowhere — mounted in a page the surfaces fell back to whatever the page sets, and
mounted in a shadow root to the reset the host puts on itself, so a menu rendered in a serif face
beside a monospace panel. The widget now gives the layer the resolved theme the same way it already
gives it to the shadow host, so a surface opens in the skin the panel is wearing and follows a skin
the user changes while it is open. `data-chat-width` stays off it: it sizes thread turns, and no
thread turn opens in the layer.

A themed layer is a place to stand, not a face of one's own. `Popover` was the one kit surface whose
content set no font: a select, a hover card, a dialog, a drawer and the list panel behind the menu and
the combobox each named the skin's body face, and a popover took whatever the box it landed in happened
to set. Inside the panel that was right by accident, and in a plain story it was not — a popover opened
on the page's own face while a select beside it opened on the skin's, which in the terminal skin is the
difference between a proportional face and JetBrains Mono. The popover's content now names the same
face its siblings name, so it stands on its own wherever it opens and the layer's font is a floor rather
than the only thing holding it up.
