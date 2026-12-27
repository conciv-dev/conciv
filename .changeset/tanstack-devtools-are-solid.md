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
