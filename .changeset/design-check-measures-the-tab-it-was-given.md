---
'@conciv/plugin-design': patch
'@conciv/plugin-recorder': patch
---

`design_check` measures the tab the call names instead of the first tab the engine happens to list, which with two pages open could be a page the call never meant. It takes an optional `tabId`, and `DesignPage` takes that tab from its caller rather than listing tabs itself. `recording_start` asks for its page the same way, so a recording with no page open is refused at once, naming the dev server to open one at, instead of waiting five seconds for a page client.
