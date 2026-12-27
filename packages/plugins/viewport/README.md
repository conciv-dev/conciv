# @conciv/plugin-viewport

The conciv viewport plugin. It shows the page at another viewport size — 390×844, 768×1024, anything between 200
and 4000 pixels a side — in the browser tab you already have open, with no iframe and no reload, so the page keeps
its state, its scroll position and its open dialogs while it reflows as it would in a window that size.

It is opt-in, and it needs the built-in page plugin, which is on in every widget: that is the channel the agent's
tool reaches your tab through.

```ts
plugins: ['@conciv/plugin-viewport']
```

- A person picks a size in the **Viewport** tab: the three presets, a width and a height of their own, and Off.
  The last preset you chose is offered as one click the next time.
- The agent calls `viewport_set({size: {width, height}})`, which asks you first and acts in the browser tab the
  call came from. `viewport_set({size: null})` puts the page back at the real window size.
- Tool card and panel read the same state, so a size the agent sets shows in the tab and the other way round.
- While the page is emulated, `<html>` carries `data-conciv-viewport="390x844"` — the device the page is being shown
  as. Off removes it, so the page, a stylesheet or devtools can tell at a glance what it is looking at.

## What will surprise you

- **A popover near the frame's edge is bounded by the real window, not by the device.** An app's menu that would
  flip inside a real phone runs into the surround instead. The widget's own menus land correctly, which is the
  trade that buys it.
- **A reload keeps the size.** The page comes back at the size it was showing, as a device stays picked in a browser's own device toolbar, and the panel shows it as chosen. Only Off, or `viewport_set({size: null})`, ends it. The size is remembered per page, so another tab on the same project is unaffected.
- **A child iframe is its own window.** It keeps the real viewport; only the page the widget runs in is emulated.
- **With classic scrollbars the reserved strip is not painted.** Geometry matches a real narrow window exactly,
  but the band where the scrollbar would sit stays blank.
