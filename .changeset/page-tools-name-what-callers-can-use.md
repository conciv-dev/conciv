---
'@conciv/protocol': patch
'@conciv/app': patch
---

The page tools now tell an outside agent what it can actually call. `page_query`, and any element a page script returns, read `background-color` and `font-size` again (`getComputedStyle().getPropertyValue` takes kebab-case only, so both came back empty), and the keys of `computedStyle` are the CSS spellings. `page_text` with no target reads the page root, as `page_dom` already did, instead of failing with "no target". The page's connection errors name both tab listings, `browser_tabs.list` in the chat and `list_tabs` over MCP, because an outside agent has only the second. The `page_screenshot` `exclude` description no longer claims conciv's UI is always left out: it is left in when the user let the agent inspect conciv.
