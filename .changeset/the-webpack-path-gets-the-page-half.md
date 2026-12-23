---
'@conciv/unplugin': patch
---

A Next app on webpack now gets the half the page loads of its plugins too. Injection was attached only through Turbopack's
rules, so `next dev --webpack` served a page with none of its plugins' hooks at all and no sign of it; the same loader is now
attached as a webpack rule beside the Turbopack one, from the same specifier list, in the order that path already
produces. A rule that cannot be attached is reported and costs the plugin's hooks, not the app.
