---
'@conciv/protocol': patch
'@conciv/client': patch
'@conciv/app': patch
'@conciv/unplugin': patch
'@conciv/home': patch
'@conciv/types': patch
'@conciv/backend-app-api': patch
'@conciv/backend-defaults': patch
'@conciv/cli': patch
'@conciv/errors': patch
'@conciv/backend-test-utils': patch
---

A conciv tab keeps one id. The hub's `tab`, the `list_tabs` rows, `conciv tools --tab` and the sandbox capabilities'
`tabId` all take the widget's `BrowserTabId`. A page that is not signed in sends it with its `href` and `title`, so
the same id names the page before and after sign-in, after a reload and after a session switch. `list_tabs` lists one
row per browser tab with the session its widget shows (`session`, `sessionTitle`), and the `browserTabs` field is
gone. A call into a tab acts in the session that tab shows at that moment. `wait_jobs` with the tab still finds the
caller's jobs after the tab switched session or closed. A call into a closed tab fails `ai.TAB_CLOSED` with the time
it closed.
The `list_tabs` answer has one schema, `TabListing` in `@conciv/protocol/schema/browser-tab` (with `TabRow` and
`TabSignIn`), which the engine builds and the CLI parses.

`opener` follows how a page signed in. A link the engine hands out where no page was open (the empty `list_tabs`
result and `conciv auth link`) carries `conciv_opener=agent` next to the code. The page strips both, sends the
opener with `auth.exchange({code, opener})`, and the engine records it with the trusted browser (`conciv auth revoke`
lists it). Every tab of a browser that signed in that way is `opener: 'agent'`, even when `navigator.webdriver` is
false, as in playwright-cli. A code typed in the dialog, or a link handed out for the user's own waiting tab, stays
`user`. `magicLinkUrl` takes a `LinkCode` (`{code, opener}`), and so do `consumeMagicLinkCode`,
`ConcivInit.loginCode` and the widget's `engine.signIn`.

A `conciv tools` command for a tool that runs in a tab (`page …`), run without `--tab`, acts in the project's one open
tab. With two or more open it fails `cli.TAB_TO_PICK` and lists them. With none it fails `cli.NO_TAB_OPEN` with the
sign-in step `list_tabs` gives.

The test kit's outside agent gains `tabs()`, the `list_tabs` rows, so a test passes the browser tab id of the
widget that shows its session as `tab`, as an agent does.
