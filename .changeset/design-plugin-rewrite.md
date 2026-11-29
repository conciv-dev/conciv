---
'@conciv/plugin-design': patch
---

Rewrite the design plugin as an add-on built on pure machines and Effect services: `design_get` reads Figma frames (REST or an attached document), `design_check`/`design_status` measure the live page against them, `design_query` reads the check log with CEL, and `design_components` lists the project's components from a module walk.
