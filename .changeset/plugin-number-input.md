---
'@conciv/frontend-plugin-api': patch
'@conciv/app': patch
---

The plugin ui offers the kit's NumberInput as `ctx.ui.NumberInput`, a controlled number field with stepper buttons (`value`, `onChange`, `onCommit`, `label`, `min`, `max`, `step`, `unit`, `disabled` and `invalid`), so a plugin can draw a size or a count with the kit's digits-only input, arrow and page stepping and unit suffix, instead of a text field.
