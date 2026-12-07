---
'@conciv/client': patch
'@conciv/app': patch
'@conciv/unplugin': patch
'@conciv/protocol': patch
'@conciv/cli': patch
'@conciv/backend-defaults': patch
---

A magic-link sign-in on a Next.js page no longer leaves `#conciv_otp=…` in the URL, neither when the page is still
compiling as the link opens nor after a later server refresh. `consumeMagicLinkCode` (`@conciv/client/magic-link`) reads
the code and removes it from the URL at once, without Next's router mark in the history state, so Next syncs to the
stripped URL. It runs in two places: the Next, webpack and rspack starter, before Next reads the URL, which hands the code
to the widget as `ConcivInit.loginCode`; and the widget itself as it renders, for every other mount. The code's name and
the link builder live once in `@conciv/protocol/magic-link` (`MAGIC_LINK_PARAM`, `magicLinkUrl`), which the engine's
login banner and `conciv auth link` use. `mountConciv` now takes one options object, `{plugins, logLevel, loginCode}`. A
failed exchange no longer leaves the code in the URL for a reload to retry: the user enters the code their terminal
prints.
