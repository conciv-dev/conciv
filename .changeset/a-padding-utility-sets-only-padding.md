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

A padding utility sets padding, and a gap has a utility of its own. `pad-optical-<n>` also set
`gap: var(--optical-px)`, so every flex or grid element that asked for optical padding silently got an optical gap
between all of its children, which nothing in its class list said and the preset's own docs never mentioned. The rule
now sets only `--optical-py`, `--optical-px`, `padding-block` and `padding-inline`.

Two sibling rules say the gap out loud: `gap-optical` sets `gap` and `gap-x-optical` sets `column-gap`, both from
the same `--optical-px` the padding publishes, so they take no step and cannot drift from the padding beside them.
Every element that wanted the gap now writes one, the value is unchanged, and those rows look exactly as before;
where a gap was never asked for it is gone, starting with the quick terminal header, whose six children were pushed
apart and whose badge wrapped to two lines.
