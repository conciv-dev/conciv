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

A coding agent can get conciv working on a page by itself. A page that is already open and waits at sign-in signs in
when its sign-in link opens in a new tab of the same browser: the new tab loads fresh, its widget signs in with the
code and stores the token, and every tab of that browser waiting at sign-in signs in with it and keeps its tab id.
`magicLinkUrl` and `conciv auth link` build a working link for a hash route: the code goes in the
route's query (`#/orders?conciv_otp=…`) and the page stays on its route. `list_tabs` and its errors give a step an
agent can take alone: an unauthorized row's `authorize` carries a sign-in link for that page, `TAB_NOT_AUTHORIZED`
repeats it, and with no page open the answer carries `signIn`, a link for the dev server's URL (from the bundler) or
the `npx @conciv/cli auth link` command. The engine hands out its one live code and issues a new one only when none is
live; a browser that asks for a code gets the live one printed again. Rows carry `opener` (`agent` for a page in a
WebDriver-driven browser, from `navigator.webdriver`, else `user`), and an unauthorized row its page's `lastActive`.
