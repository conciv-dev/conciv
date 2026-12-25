---
'@conciv/app': patch
---

A reader who opens Settings no longer leaves a form behind. The Solid adapter of TanStack Form threw away what
`FormApi.mount()` returns, so each mounted form kept three `window` listeners — `form-devtools:request-form-state`,
`request-form-reset` and `request-form-force-submit` — whose handlers hold the form, its store and its field records
for the life of the page; its sibling adapters (`createField`, `createFieldGroup`, `createFormGroup`) all release the
same cleanup. A patch on `@tanstack/solid-form` releases it the same way. Measured over 60 settings visits in one
mounted widget: three listeners and 184 retained objects a visit, down to none.
