---
'@conciv/protocol': patch
'@conciv/client': patch
'@conciv/app': patch
'@conciv/unplugin': patch
'@conciv/backend-app-api': patch
'@conciv/backend-defaults': patch
'@conciv/cli': patch
'@conciv/errors': patch
---

A coding agent can get conciv working on a page by itself. A page that is already open signs in when it is navigated
to its sign-in link: the host entry (the Vite page's `/@conciv/widget.js` and the Next, webpack and rspack starter alike) takes the first code before the app's router starts, and takes a `#conciv_otp=` code that arrives later by `popstate` or `hashchange`
(`watchMagicLinkCodes` in `@conciv/client/magic-link`), before the host router sees it, strips it the same way, and hands
it to the mounted widget through its handle (`engine.signIn({code})` on `WidgetApi`; `mountConciv` now resolves the
widget's `rpc`). `magicLinkUrl` and `conciv auth link` build a working link for a hash route: the code goes in the
route's query (`#/orders?conciv_otp=…`) and the page stays on its route. `list_tabs` and its errors give a step an
agent can take alone: an unauthorized row's `authorize` carries a sign-in link for that page, `TAB_NOT_AUTHORIZED`
repeats it, and with no page open the answer carries `signIn`, a link for the dev server's URL (from the bundler) or
the `npx @conciv/cli auth link` command. The engine hands out its one live code and issues a new one only when none is
live; a browser that asks for a code gets the live one printed again. Rows carry `opener` (`agent` for a page in a
WebDriver-driven browser, from `navigator.webdriver`, else `user`), and an unauthorized row its page's `lastActive`.
