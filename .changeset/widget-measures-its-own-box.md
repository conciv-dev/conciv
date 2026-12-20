---
'@conciv/app': patch
'@conciv/ui-kit-system': patch
---

The widget's layout now measures its own box instead of the window. Its breakpoints — the phone layout for the panel tabs, the mobile plugin views, the plugins' `phone` flag and the compact session header, and the sheet threshold the launcher reads — come from the size of the widget's own host element, measured with a `ResizeObserver`, falling back to the window only where the widget really is the window. In a dock the host is its container rather than the window, so those breakpoints now describe the surface the user is looking at; and a page shown at another viewport size by the viewport plugin no longer flips the widget floating above it into its phone layout.

`@conciv/ui-kit-system` exports `useEnvironmentContext` beside `EnvironmentProvider`, so a consumer reads the root node it provided through the kit rather than reaching into Ark UI itself.
