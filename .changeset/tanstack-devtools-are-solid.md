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
