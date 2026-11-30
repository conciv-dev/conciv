# @conciv/grab

The conciv element-grab contract: the grab data types
(`Grab`/`GrabPreview`/`DomPreview`/`ImagePreview`/`ElementSource`) and the `GrabActions` picker shape
shared by the widget and the page plugin.

Part of [conciv](https://github.com/conciv-dev/conciv). It ships as a dependency of the
umbrella package; install that:

```sh
npm install -D @conciv/it
```

## Invariants

- The grab data types are owned by `@conciv/frontend-plugin-api/grab`, this package's only runtime dependency; it
  re-exports them and adds the picker shape (`GrabActions`, `GrabProvider`) and two label helpers (`src/grab.ts`).
- `@conciv/grab/capture` (`src/capture/capture.ts`) exports the page-capture schema: `CaptureSchema`, `AnchorSchema`,
  `CAPTURE_MEDIA_TYPE` and `CAPTURE_MAX_BYTES` (`src/capture/schema.ts`). Its fixtures are `test/fixtures/i-04`.
- `captureDocument(doc, {siteKey, pick?})` (`src/capture/sanitise.ts`, exported from `@conciv/grab/capture`) is the DOM-only
  sanitiser: it reads a `Document` and returns a `Capture` that has already passed `CaptureSchema`. Form values, passwords,
  hidden inputs, emails, card numbers (Luhn) and URL queries and fragments are removed and counted in `redactions`; no
  value of a field it redacts survives anywhere in the capture, including a collision with visible text, which becomes
  `[value]`. Outline text nodes are cut at 120 characters; the outline stays within `CAPTURE_OUTLINE_MAX_BYTES` and the
  whole capture within `CAPTURE_MAX_BYTES`, truncating a larger page to fit. It never sets `screenshotRef`.
  Its fixtures are `test/fixtures/sanitiser` (12 pages and `pages.json`).
- Known limits of the prototype: a secret in free text with no field, URL or card or email shape is not detected, and
  screenshots are not masked.
- `tsconfig.json` extends `@internal/tsconfig/tsconfig.web.json` (`lib: [ES2025, DOM, DOM.Iterable]`) with
  `types: []`.

## Side Effects

- None

## Verification

- Run: `pnpm exec turbo run test --filter=@conciv/grab` from the repo root (turbo builds the package and its dependencies first)
