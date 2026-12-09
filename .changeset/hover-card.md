---
'@conciv/ui-kit-system': minor
---

`HoverCard` is compound parts in Ark's names: `HoverCard.Root`, `HoverCard.Trigger` (with Ark's `value`), `HoverCard.Content` and `HoverCard.Context`. Several triggers share the one card, which glides between them, resizes to the new content and fades it in. The composed single-trigger `HoverCard` (`trigger`, `label` props) moved to `@conciv/ui-kit-chat`; `HoverCardGroup`, `useHoverCardGroup` and the `springEasing` export are gone.
