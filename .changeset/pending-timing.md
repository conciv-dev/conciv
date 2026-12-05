---
'@conciv/types': patch
'@conciv/client': patch
'@conciv/frontend-plugin-api': patch
'@conciv/ui-kit-system': patch
'@conciv/plugin-recorder': patch
'@conciv/plugin-tanstack': patch
'@conciv/app': patch
---

No loader flash: `pending(work)` and `PENDING = {ms: 300, minMs: 500}` in `@conciv/types` (re-exported from `@conciv/frontend-plugin-api`) settle work that finishes within 300ms at once, and anything slower no earlier than 800ms after it started. The engine query utils wrap a query's first load and every mutation in it, plugin bundle loads go through it, and the router's pending timing reads the same constant. The kit `Loader` (and so a busy button) stays hidden for the first 300ms through the `--chat-pending-delay` token and the `anim-pending` shortcut. The recorder waits for its recording and player through Suspense instead of its own loading branches. Plugins get `ctx.ui.Loading({title})`, a whole loading state (the Loader in an icon tile above the title) that shows nothing for the first 300ms; the recorder, the terminal, the TanStack devtools and the shell's own loading states use it, so their titles no longer flash either.
