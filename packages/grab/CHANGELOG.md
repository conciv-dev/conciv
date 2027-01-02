# @conciv/grab

## 0.0.27

### Patch Changes

- Updated dependencies [[`d738975`](https://github.com/conciv-dev/conciv/commit/d738975e74861ec1008b26c4f98cd3b1eb20f110), [`4a79ab4`](https://github.com/conciv-dev/conciv/commit/4a79ab40624dc26449586223f932b4b6f14dec27), [`5d97f76`](https://github.com/conciv-dev/conciv/commit/5d97f7696b8facaa71019bbc8a1d28513290ea50), [`6de6982`](https://github.com/conciv-dev/conciv/commit/6de698230028a09bdf994cf4b2f03cf843afde0f), [`1873218`](https://github.com/conciv-dev/conciv/commit/1873218834818b7f3d75b07b1ea0e27ce6b85c36), [`196bbcb`](https://github.com/conciv-dev/conciv/commit/196bbcba4a33b385ef955dd23e4dc6cb1d07a167), [`0d4ea1a`](https://github.com/conciv-dev/conciv/commit/0d4ea1ad5fda38e149e19b77d3370cf887e79c71), [`27cb556`](https://github.com/conciv-dev/conciv/commit/27cb5568e35a4d59ffdc8758549ab04aae989232), [`8bec0bd`](https://github.com/conciv-dev/conciv/commit/8bec0bdaa6592f0373142c7db75920b9e5624f8e), [`ece2193`](https://github.com/conciv-dev/conciv/commit/ece2193c44f6005f5adcff31d473b8c5c2f561aa)]:
  - @conciv/frontend-plugin-api@0.0.27

## 0.0.26

### Patch Changes

- [#1249](https://github.com/conciv-dev/conciv/pull/1249) [`a309177`](https://github.com/conciv-dev/conciv/commit/a3091775af2f9b58660b51ae0baaa4cfdd8f66e0) Thanks [@omridevk](https://github.com/omridevk)! - Every package declares `sideEffects`: `false`, or the narrowest list of files that run something at load (CSS, worker and CLI entries, the Next.js widget start, the mascot's GSAP plugin registration, the page plugin's hot-update listener, the engine's module digest probe), so bundlers drop the modules a host does not use. Error catalogs and pure factories carry `@__PURE__` / `@__NO_SIDE_EFFECTS__` annotations.
- Updated dependencies [[`661d85b`](https://github.com/conciv-dev/conciv/commit/661d85bf1d676502037d940135857868d5f18cbc), [`d61feb6`](https://github.com/conciv-dev/conciv/commit/d61feb60ab55ef7a10b155bbaecdea01ffa84d3f), [`55f3e87`](https://github.com/conciv-dev/conciv/commit/55f3e87ee8894853ad352363bcbe6e80c3666c33), [`55f3e87`](https://github.com/conciv-dev/conciv/commit/55f3e87ee8894853ad352363bcbe6e80c3666c33), [`e908b89`](https://github.com/conciv-dev/conciv/commit/e908b895fbcbcd844416b5a094c528b4ba82fb6e), [`64152f4`](https://github.com/conciv-dev/conciv/commit/64152f4228f8c712610a345a42cb609af52021e2), [`3f466ad`](https://github.com/conciv-dev/conciv/commit/3f466adede6b174eb598bff70ea4cff338438908), [`a461d6e`](https://github.com/conciv-dev/conciv/commit/a461d6e7a178a896d4ac4aa6ba2cdc2b4952d603), [`a96fe4c`](https://github.com/conciv-dev/conciv/commit/a96fe4c305894c830a9c457f6e8392b4f1bea9d6), [`0ab97e3`](https://github.com/conciv-dev/conciv/commit/0ab97e3f7db952f4163d2d9869ff0d45adad0881), [`d529ef3`](https://github.com/conciv-dev/conciv/commit/d529ef3214548c04be4e450c397ada4bcd9e1dd8), [`0a7cf3b`](https://github.com/conciv-dev/conciv/commit/0a7cf3bd9290909f02ed994a4f3540a66ab09dcb), [`9bba78e`](https://github.com/conciv-dev/conciv/commit/9bba78e540ece77afa552cc549e4ed5dfabe9deb), [`15c851a`](https://github.com/conciv-dev/conciv/commit/15c851add6071aab439073dd36c6d2a5cddc0f41), [`968dea8`](https://github.com/conciv-dev/conciv/commit/968dea89cff6c10d43cdc80be38210d404a378ba), [`55f3e87`](https://github.com/conciv-dev/conciv/commit/55f3e87ee8894853ad352363bcbe6e80c3666c33), [`961c1e4`](https://github.com/conciv-dev/conciv/commit/961c1e4e4f549caf6c5b009fcfa9cdda37d410db), [`2555825`](https://github.com/conciv-dev/conciv/commit/25558251afccd0e6185a04e8ecf7a91e44880ae5), [`b5950de`](https://github.com/conciv-dev/conciv/commit/b5950de640e771eab03d57c0ece59ec6f5daf4d1), [`5e2d653`](https://github.com/conciv-dev/conciv/commit/5e2d653e69311ed946da026069f83fb1ca8f6ad9), [`9a67ddc`](https://github.com/conciv-dev/conciv/commit/9a67ddc3032000a725b4504dccb443625ef82ea6), [`9819e0c`](https://github.com/conciv-dev/conciv/commit/9819e0c1ad1c0db9d3c3be13b33e01deaafeb2b7), [`9a67ddc`](https://github.com/conciv-dev/conciv/commit/9a67ddc3032000a725b4504dccb443625ef82ea6), [`1403f5d`](https://github.com/conciv-dev/conciv/commit/1403f5dce20eb64a81d43cccb3f5bd973fc48bdb), [`1e78b33`](https://github.com/conciv-dev/conciv/commit/1e78b3371a2445c01dc75e3a0d76f132df3b3150), [`15c851a`](https://github.com/conciv-dev/conciv/commit/15c851add6071aab439073dd36c6d2a5cddc0f41), [`34242b8`](https://github.com/conciv-dev/conciv/commit/34242b86426325962d3612fa21fbe06039fd3325), [`9b6e7ef`](https://github.com/conciv-dev/conciv/commit/9b6e7efa8fd43b2b284b9722d566800e5345acf5), [`9819e0c`](https://github.com/conciv-dev/conciv/commit/9819e0c1ad1c0db9d3c3be13b33e01deaafeb2b7), [`2405cd4`](https://github.com/conciv-dev/conciv/commit/2405cd42f6311a54071c314496f3ba8d7ae95f59), [`4d0b511`](https://github.com/conciv-dev/conciv/commit/4d0b51195e8a27d5dcbe09f12d8ea51c4f038d9d), [`48bdd4e`](https://github.com/conciv-dev/conciv/commit/48bdd4e01be490b5f93508185cc74307ff5b48e8), [`782e853`](https://github.com/conciv-dev/conciv/commit/782e853ba9d04f503359a5c0c1ffbdd21f83a9c7), [`4580612`](https://github.com/conciv-dev/conciv/commit/458061261a87aea92621fff71b01dbfd1b0e994e)]:
  - @conciv/frontend-plugin-api@0.0.26

## 0.0.25

### Patch Changes

- [#1217](https://github.com/conciv-dev/conciv/pull/1217) [`74d3b55`](https://github.com/conciv-dev/conciv/commit/74d3b550f749a7beb5fade7d735d7a41caf8ad41) Thanks [@omridevk](https://github.com/omridevk)! - Every library builds with tsdown, as devframe builds its packages; Vite builds only the app bundles (the widget, the
  shell and the plugins' `./plugin-experimental` bundles). A library's `dependencies` and `peerDependencies` stay
  external, so some kits now import packages they used to bundle. `@conciv/unplugin` depends on `@conciv/protocol`.

- [#1212](https://github.com/conciv-dev/conciv/pull/1212) [`1237734`](https://github.com/conciv-dev/conciv/commit/1237734bce516783f7dbc4f40e6ef2c8fba4765d) Thanks [@omridevk](https://github.com/omridevk)! - Every package builds with Vite: one shared library build in `@internal/vite-config` (Vite environments, `rolldown-plugin-dts` for the declarations). tsdown and the separate `tsc` declaration step are gone. Libraries with several entries ship one file per module, so no declaration chunk sits outside `exports`. `experimental()` configures only the `client` environment.
- Updated dependencies [[`74d3b55`](https://github.com/conciv-dev/conciv/commit/74d3b550f749a7beb5fade7d735d7a41caf8ad41), [`1e1c3e5`](https://github.com/conciv-dev/conciv/commit/1e1c3e51d7e1adeb709b54136f5d3e3e2f8d3243), [`1173bd1`](https://github.com/conciv-dev/conciv/commit/1173bd1df39283754eae2b9e3f420ba33777941a), [`1237734`](https://github.com/conciv-dev/conciv/commit/1237734bce516783f7dbc4f40e6ef2c8fba4765d)]:
  - @conciv/frontend-plugin-api@0.0.25

## 0.0.24

### Patch Changes

- Updated dependencies []:
  - @conciv/frontend-plugin-api@0.0.24

## 0.0.23

### Patch Changes

- [#1153](https://github.com/conciv-dev/conciv/pull/1153) [`8ba04d3`](https://github.com/conciv-dev/conciv/commit/8ba04d3c02c5c34680508f2ff6fdbf8227049e4f) Thanks [@omridevk](https://github.com/omridevk)! - A grabbed element is now a composer note, as every other note: the composer's grab button runs the first registered `GrabPicker`, and the page plugin's picker picks the element, saves the grab on the engine and attaches a note (origin `page`, `href: page-grab:<id>`) that its own note card draws with the element's picture, in the composer and in the sent message, also after a reload. The grab's picture is now drawn with snapdom, as `page_screenshot` draws, so it is a real image. The model reads the note's sentence (`The user referenced the grabbed <Component> element <snippet> at <file>:<line>:<column>.`) and, as an image part of the same message, the picture. The terminal keeps its own picked grabs: each shows in the terminal toolbar as a chip with a remove button, and Enter pastes them into the CLI and empties the list; the panel view no longer draws a strip of staged grabs.

  Public surface: the `GrabApi` contract (`@conciv/frontend-plugin-api/grab`) is deleted. A plugin that wants the user to pick an element calls the `Page` contract's `pick()`, which now resolves the whole `Grab` (text, snippet, source, rect, preview, frames) and attaches nothing; the terminal, the whiteboard's Comment pill and plugins use it. `NoteCard` in `@conciv/frontend-plugin-api` is now an opaque token: its public type shows nothing usable, and only conciv's own plugins draw note cards; a third-party note shows the host chip. `@conciv/grab` drops its `./grab-attachment` entry (`GRAB_MIME`, `grabToFile`, `grabToPayload`, `parseGrabPayload`, `imagePreviewBudget`, `MAX_PAYLOAD_BYTES`) and its `GrabApi` type (`GrabActions` is the picker shape); the engine no longer expands grab attachments, and the chat turn has no attachment expanders. `@conciv/plugin-page/client` no longer exports `pageAttachmentCards` or `fitImagePreview`.

- [#868](https://github.com/conciv-dev/conciv/pull/868) [`fad5a3c`](https://github.com/conciv-dev/conciv/commit/fad5a3cf2f02e10db265c7bf5cebdef0ef97f6af) Thanks [@omridevk](https://github.com/omridevk)! - Names ending in "Of" are gone from conciv code: every function, type and member is named with a verb first that says what it does, and the `conciv/no-of-suffix` lint rule keeps it that way. Renamed public exports: `@conciv/types/chat-event-types` `approvalAskOf` is now `readApprovalAsk` and `approvalSettledOf` is now `readApprovalSettled`; `@conciv/extension` `ConfigOf` is now `InferConfig` and `SettingsOf` is now `InferSettings`; `@conciv/db` `modelOf` is now `readModel`; `@conciv/ui-kit-chat` `parentToolCallIdOf` is now `readParentToolCallId`, and `rowMarkOf` (`@conciv/ui-kit-chat/tools`) is now `resolveRowMark`; `@conciv/ui-kit-chat-tools` `patchTextOf` is now `readPatchText`. Renamed public members: `@conciv/ai/client` `ChatSession.harnessOf` is now `readHarness`, and the `@conciv/ai/server` `drizzleChatStores` option `harnessOf` is now `readHarness`; `@conciv/mascot-react` `MascotContextValue.claimOf` is now `readClaim`; `@conciv/ui-kit-system` `VirtualListProps` `sizeOf` and `keyOf` are now `readSize` and `readKey`.

- [#985](https://github.com/conciv-dev/conciv/pull/985) [`42d787a`](https://github.com/conciv-dev/conciv/commit/42d787a6cfa7e2ba6354291998665637d0813580) Thanks [@omridevk](https://github.com/omridevk)! - `@conciv/backend-plugin-api` gains two browser subpaths: `@conciv/frontend-plugin-api/page` declares the `Page` contract (`symbolicate`, `toast`, `capture` with `exclude` and `plugins`, a list of snapdom plugins typed by `@zumer/snapdom`'s own `SnapdomPlugin`, so `@conciv/backend-plugin-api` now depends on `@zumer/snapdom`), the `ReactTree` contract (`rootFibers`, `dehydrate`, `describe`, `locate`, `frames`) and the `PageEffect` registry; `@conciv/frontend-plugin-api/grab` declares the `GrabApi` contract (`pick`, `comment`, `grabbable`, `stage`, `staged`, `clear`) and the `GrabPicker` registry. A plugin's browser bundle may require both. The element grab types (`ElementSource`, `ElementRect`, `Grab`, `GrabPreview`, `DomPreview`, `ImagePreview`, `GrabFrame`) now live in `@conciv/frontend-plugin-api/grab` and `@conciv/grab` re-exports them; `DehydrateOptions` lives in `@conciv/frontend-plugin-api/page` and `@conciv/page` re-exports it.
- Updated dependencies [[`4838e56`](https://github.com/conciv-dev/conciv/commit/4838e56446c33acb7f8e9005e02be9f307bda980), [`35e9999`](https://github.com/conciv-dev/conciv/commit/35e9999ccf358fae142e6d521e0f795ad10862b4)]:
  - @conciv/frontend-plugin-api@0.0.23

## 0.0.22

No changes in this release.

## 0.0.21

No changes in this release.

## 0.0.20

No changes in this release.

## 0.0.19

## 0.0.18

## 0.0.17

## 0.0.16

### Patch Changes

- [#143](https://github.com/conciv-dev/conciv/pull/143) [`af04b36`](https://github.com/conciv-dev/conciv/commit/af04b368a4b7bf2eecf3fb20f0b6c0949368ce1e) Thanks [@omridevk](https://github.com/omridevk)! - Make the grab contract host-neutral: replace `StagedGrab.snapshot: ElementSnapshot` with `preview: GrabPreview`, a `dom | image` discriminated union so non-web hosts can emit a grab without a live `HTMLElement`, and add optional `GrabApi.grabbable`.

## 0.0.15

## 0.0.14

## 0.0.13

## 0.0.12

## 0.0.11

## 0.0.10

## 0.0.9

## 0.0.8

## 0.0.7

## 0.0.6

## 0.0.5

### Patch Changes

- [`8cb9336`](https://github.com/conciv-dev/conciv/commit/8cb9336039f829d66166a2bb0635d97b84454139) Thanks [@omridevk](https://github.com/omridevk)! - new version with fixed deps

## 0.0.4

## 0.0.3

## 0.0.2

## 0.0.1
