---
'@conciv/backend-plugin-api': patch
---

Lifting a plugin's `hooks` out of its engine part is done with babel and reprinted, the way TanStack Start's compiler
reprints every module it rewrites, instead of cutting byte ranges out of the entry's own text. The output is handed
straight to the host bundler, which reparses it, so the reprint differs from the previous text only in blank lines,
wrapping, quotes, semicolons, trailing commas and arrow parentheses. With that, the hand-written declaration map,
dependency graph and shadowing walk have no caller left and are deleted.
