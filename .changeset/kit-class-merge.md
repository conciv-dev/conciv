---
'@conciv/ui-kit-system': minor
'@conciv/ui-kit-chat': patch
'@conciv/ui-kit-tap': patch
'@conciv/ui-kit-terminal': patch
'@conciv/plugin-whiteboard': patch
'@conciv/app': patch
---

A class you pass to a kit part now replaces the kit's class of the same kind: every part merges it with `cn()`, which `@conciv/ui-kit-system` exports (tailwind-merge, taught the conciv preset's rules). No `!important` is needed or allowed any more.
