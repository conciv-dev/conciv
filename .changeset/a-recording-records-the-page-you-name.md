---
'@conciv/plugin-recorder': minor
---

A recording records the page you name. `recording_start` and `recording_pull` take an optional `tabId` and resolve it with `tool.tab.get`, and the capture remembers that page for its whole life: the startup wait watches that page's own stream, so another page streaming no longer satisfies it, and `recording_stop` answers the log and keyframes of the page its capture was started for instead of whichever page streamed last. The recorder's rpc is keyed by the browser tab the events came from — the browser part sends `ctx.browserTab.id` where it used to mint a random id per panel mount, so a page keeps its ring across a reload and a remount, and `flush`, `window`, `since`, `log` and `recordings.save` take `tabId` in place of `clientId`.
