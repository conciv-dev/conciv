---
'@conciv/client': patch
'@conciv/app': patch
'@conciv/unplugin': patch
---

A magic-link sign-in on a Next.js page that is still compiling no longer leaves `#conciv_otp=…` in the URL. Next
creates its router from the URL before it hydrates, and wrote the code back when the widget removed it during that
wait. `consumeMagicLinkCode` (`@conciv/client/magic-link`) reads the code and removes it from the URL at once. It runs
in two places: the Next, webpack and rspack starter, before Next reads the URL, which hands the code to the widget as
`ConcivInit.loginCode`; and the widget itself as it renders, for every other mount. `mountConciv` now takes one
options object, `{plugins, logLevel, loginCode}`. A failed exchange no longer leaves the code in the URL for a reload
to retry: the user enters the code their terminal prints.
