---
'@conciv/frontend-plugin-api': patch
'@conciv/plugin-page': patch
'@conciv/errors': patch
'@conciv/app': patch
---

A plugin loads a part on first render with a `loader` instead of its own lazy code: `Panel` takes `loader` in place of `render`, with optional `pendingComponent` and `errorComponent` (which gets the error and a `retry`); `ToolRegistry` takes a `loader` that returns both `render` and `errorComponent` from one chunk. A loader contribution with `preload: true` starts loading when the plugin is set up, so its first instance renders at once; the page plugin's cards preload, and the terminal panel does not. The widget loads each part once, shows its loader (or the pending component) meanwhile, shows the crashed card (or the error component) when the load fails, with a Retry that loads it again, and renders every later instance at once. One instance that unmounts while the part loads no longer leaves the others empty. The page plugin's cards and session card and the terminal panel use it, and a plugin may no longer use Solid's `lazy` (`conciv/plugin-no-solid-lazy`). The new `widget-plugin.PART_NOT_LOADED` error names a part that did not load. A preload that fails is written to the plugin's log, and once a part that failed loads, its error leaves the plugin list.
