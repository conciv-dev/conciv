---
'@conciv/plugin-tanstack': patch
---

The TanStack plugin's devtools flight, its flight animation, its devtools panels and its settings page run as
plain Solid instead of Effect, and the plugin's Solid-to-Effect bridges are gone. The flight machine decides
exactly what it decided before, from the same three sources in the same order: the saved buttons load first,
then the plugin answers the page about what it shows, then the page's announcements crossed with the tab
layout. A flight is a promise an `AbortController` cancels per devtool, where a `FiberMap` used to, so a button
that is cancelled mid-flight comes back and a landed one still toasts once. Window listeners, flight
animations and fliers are released by the Solid owner that created them, and a disposed plugin dispatches
nothing and hands TanStack's own buttons back. The engine half of the plugin still runs on Effect.

The flight machine now owns every decision it used to share with its driver: it derives the lost, ready and
closed transitions itself from one observation of which buttons the page shows and which tabs are open, it
emits the show and hide actions that tell a devtool what it is instead of leaving the driver to re-derive
them, and it holds the policy that maps a devtool to conciv's tabs. The driver is left with the window
listeners, the start rectangle, the animation, the flights it cancels and the stored buttons.

A TanStack devtools button whose flight into one of conciv's tabs failed used to stay hidden for the rest of
the session, with no toast and no switch in settings that could bring it back, because the failure never told
the flight machine the flight had ended. A failure now ends the flight the same way a landing does: the button
is hidden, its toast names the tabs it moved into, and the project remembers the choice, so the settings switch
brings it back. A failure in one tab also no longer stops the logo flying into the others.
