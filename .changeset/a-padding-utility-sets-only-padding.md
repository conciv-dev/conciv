---
'@conciv/ui-kit-chat-tools': patch
'@conciv/plugin-whiteboard': patch
'@conciv/plugin-recorder': patch
'@conciv/ui-kit-terminal': patch
'@conciv/ui-kit-system': patch
'@conciv/plugin-try-it': patch
'@conciv/ui-kit-chat': patch
'@conciv/app': patch
---

A padding utility sets padding. `pad-optical-<n>` also set `gap: var(--optical-px)`, so every flex or grid element
that asked for optical padding silently got an optical gap between all of its children, which nothing in its class
list said and the preset's own docs never mentioned. The rule now sets only `--optical-py`, `--optical-px`,
`padding-block` and `padding-inline`, and the elements that want their children spaced by that same optical value
write `gap-[var(--optical-px)]` themselves, beside the padding, the way three of them already did. The value is
unchanged wherever it was wanted, so those rows look exactly as before; where a gap was never asked for it is gone,
starting with the quick terminal header, whose six children were pushed apart and whose badge wrapped to two lines.
