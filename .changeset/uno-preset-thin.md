---
'@conciv/app': patch
'@conciv/ui-kit-system': patch
'@conciv/ui-kit-chat': patch
---

The shared UnoCSS preset holds only the design two packages share: the theme sits on Wind4's own keys (`rounded-lg`, `font-mono`, `ease-out`, `shadow-lg`, `text-sm`) and the `*-chat-*` type, radius, font, ease and shadow classes are gone, while styling that one component uses lives in that component. The skins are hand-written CSS variables in `@conciv/ui-kit-system/tokens.css`, switched by `data-theme`, and the generated skin modules and token data exports are removed. In the terminal skin every corner is square and pills stay round. The launcher, edge tab and status group count badges share one round badge. A panel ruler lit by a touch goes dark when the finger lifts.
