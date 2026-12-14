---
'@conciv/ui-kit-system': minor
---

A class you pass to a kit part now replaces the kit's class of the same kind: every part merges it with `cn()`, which `@conciv/ui-kit-system` exports (tailwind-merge, taught the conciv preset's rules). A caller's longhand next to a kit rule's shorthand of another kind (`px-3` beside `pad-optical-1.5`) keeps both, and the stylesheet order decides between them. No `!important` is needed or allowed any more.
