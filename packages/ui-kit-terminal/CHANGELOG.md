# @conciv/ui-kit-terminal

## 0.0.27

### Patch Changes

- [#1992](https://github.com/conciv-dev/conciv/pull/1992) [`36e9d5a`](https://github.com/conciv-dev/conciv/commit/36e9d5a093cfc35e589c63cfe164a71fa1cd698f) Thanks [@omridevk](https://github.com/omridevk)! - A padding utility sets padding, and a gap has a utility of its own. `pad-optical-<n>` also set
  `gap: var(--optical-px)`, so every flex or grid element that asked for optical padding silently got an optical gap
  between all of its children, which nothing in its class list said and the preset's own docs never mentioned. The rule
  now sets only `--optical-py`, `--optical-px`, `padding-block` and `padding-inline`.

  Two sibling rules say the gap out loud: `row-optical-<n>` sets that padding and `gap`, and `row-x-optical-<n>` sets
  it and `column-gap`, both from the same `--optical-px` the padding publishes, so one class carries a whole row and
  its halves cannot drift apart. Every element that wanted the gap now writes one of them in place of its
  `pad-optical-<n>`, the value is unchanged, and those rows look exactly as before; where a gap was never asked for it
  is gone, starting with the quick terminal header, whose six children were pushed apart and whose badge wrapped to
  two lines.

- Updated dependencies [[`e697dd3`](https://github.com/conciv-dev/conciv/commit/e697dd354b76febb37065d5c9fcf111ed6ee9262), [`75358fe`](https://github.com/conciv-dev/conciv/commit/75358fe88ddbc3a35ee15706574801bd578103df), [`36e9d5a`](https://github.com/conciv-dev/conciv/commit/36e9d5a093cfc35e589c63cfe164a71fa1cd698f), [`556a9a4`](https://github.com/conciv-dev/conciv/commit/556a9a4111ff6a3a96d4b5059730d4f8bf5ca29e), [`556a9a4`](https://github.com/conciv-dev/conciv/commit/556a9a4111ff6a3a96d4b5059730d4f8bf5ca29e), [`b8a0705`](https://github.com/conciv-dev/conciv/commit/b8a0705efd9cb9b144ca916e7bb1747255ede98c), [`ea5cac7`](https://github.com/conciv-dev/conciv/commit/ea5cac7261d13ffb4d2792b2d1c9aa7ee5b5ee6b), [`0d4ea1a`](https://github.com/conciv-dev/conciv/commit/0d4ea1ad5fda38e149e19b77d3370cf887e79c71), [`3f44510`](https://github.com/conciv-dev/conciv/commit/3f445102b9a5551df2f867a968d2f0b938d0cadf), [`5d991ff`](https://github.com/conciv-dev/conciv/commit/5d991ffa72b05ba338f99f8bbd1847cb9c0d2adc), [`2c3f0b8`](https://github.com/conciv-dev/conciv/commit/2c3f0b88d6d61fc67906e5bfe0f7ff475233d772), [`2bc0f19`](https://github.com/conciv-dev/conciv/commit/2bc0f199766d7ec0720880668a934d9f50d47981), [`4f62403`](https://github.com/conciv-dev/conciv/commit/4f62403cf518cbba56ee42fb281289e63a568fe9), [`0d4ea1a`](https://github.com/conciv-dev/conciv/commit/0d4ea1ad5fda38e149e19b77d3370cf887e79c71), [`069b27c`](https://github.com/conciv-dev/conciv/commit/069b27cac3037267bb33c7725379cf7166aa8c2c), [`069b27c`](https://github.com/conciv-dev/conciv/commit/069b27cac3037267bb33c7725379cf7166aa8c2c), [`09f1a24`](https://github.com/conciv-dev/conciv/commit/09f1a24ac26fba1254d156810940ebe1c3188b4a), [`79207a0`](https://github.com/conciv-dev/conciv/commit/79207a0381c41b308e927a87f3df3c55a80ab7c0)]:
  - @conciv/errors@0.0.27
  - @conciv/ui-kit-system@0.0.27
  - @conciv/types@0.0.27

## 0.0.26

### Patch Changes

- [#1249](https://github.com/conciv-dev/conciv/pull/1249) [`a309177`](https://github.com/conciv-dev/conciv/commit/a3091775af2f9b58660b51ae0baaa4cfdd8f66e0) Thanks [@omridevk](https://github.com/omridevk)! - Every package declares `sideEffects`: `false`, or the narrowest list of files that run something at load (CSS, worker and CLI entries, the Next.js widget start, the mascot's GSAP plugin registration, the page plugin's hot-update listener, the engine's module digest probe), so bundlers drop the modules a host does not use. Error catalogs and pure factories carry `@__PURE__` / `@__NO_SIDE_EFFECTS__` annotations.

- [#1580](https://github.com/conciv-dev/conciv/pull/1580) [`9b6e7ef`](https://github.com/conciv-dev/conciv/commit/9b6e7efa8fd43b2b284b9722d566800e5345acf5) Thanks [@omridevk](https://github.com/omridevk)! - Icons are as big as their text: every Lucide icon is `1em` square, and icons no longer carry a pixel size or a size class. The kit `Icon` and the plugin API's `ui.Icon` no longer take `size`.

  Spacing and sizes use fewer numbers: every padding, gap, inset, translate, width and height that sat between two common steps moves to the nearest one, so a few paddings, gaps and popup widths shift by a pixel or a few.

  The launcher's robot sits a little higher in its button, halfway between the whole drawing centred and its head centred; `robotSkin` gains `headFractions`, the head's top and bottom as fractions of the drawing, for that. The launcher's "Unauthorized" label holds its warning icon, which fades in as the label opens, and the corner badge fades where it rests.

- Updated dependencies [[`edd5800`](https://github.com/conciv-dev/conciv/commit/edd580062f540409dc483a5096961955e9399b98), [`47c3964`](https://github.com/conciv-dev/conciv/commit/47c3964949144487b7c222509a89f30fbc4ece33), [`eae6948`](https://github.com/conciv-dev/conciv/commit/eae694802bdf8e2df5d7578e225b70f43780c314), [`6ae8d11`](https://github.com/conciv-dev/conciv/commit/6ae8d11a2bce507dcfbc06d8ac0571cba28461e0), [`aaac015`](https://github.com/conciv-dev/conciv/commit/aaac01507c53fd7fc37d6fde8f430c21526bef23), [`227439c`](https://github.com/conciv-dev/conciv/commit/227439c1f947336eefd9ef401d34e9cb4fd22259), [`5964065`](https://github.com/conciv-dev/conciv/commit/5964065162b0d518191040f8e7c5f33778ab3034), [`866c472`](https://github.com/conciv-dev/conciv/commit/866c472d655611ea0c66335a88011811ba60f94b), [`b6b8632`](https://github.com/conciv-dev/conciv/commit/b6b86321323217f9d53aa6b24eb30f452f2f36fd), [`d61feb6`](https://github.com/conciv-dev/conciv/commit/d61feb60ab55ef7a10b155bbaecdea01ffa84d3f), [`55f3e87`](https://github.com/conciv-dev/conciv/commit/55f3e87ee8894853ad352363bcbe6e80c3666c33), [`91fd42e`](https://github.com/conciv-dev/conciv/commit/91fd42e96bb2c5e39a7313d8bf7a87189c3e0ccf), [`55f3e87`](https://github.com/conciv-dev/conciv/commit/55f3e87ee8894853ad352363bcbe6e80c3666c33), [`55f3e87`](https://github.com/conciv-dev/conciv/commit/55f3e87ee8894853ad352363bcbe6e80c3666c33), [`2ba1593`](https://github.com/conciv-dev/conciv/commit/2ba15932093d3488ca94c28be861298ea1c83ab3), [`f1aa74c`](https://github.com/conciv-dev/conciv/commit/f1aa74c697d6958481cdd0d69240faa67c54d4f2), [`c365881`](https://github.com/conciv-dev/conciv/commit/c3658815bab141b76f6928c6263793946231bdaa), [`8475d65`](https://github.com/conciv-dev/conciv/commit/8475d6554abbacd5571d8048214d443238ad49b5), [`838ccc1`](https://github.com/conciv-dev/conciv/commit/838ccc1956c831e3a499ddefa3fe497cc07459b4), [`a96fe4c`](https://github.com/conciv-dev/conciv/commit/a96fe4c305894c830a9c457f6e8392b4f1bea9d6), [`a96fe4c`](https://github.com/conciv-dev/conciv/commit/a96fe4c305894c830a9c457f6e8392b4f1bea9d6), [`96411e7`](https://github.com/conciv-dev/conciv/commit/96411e778168b573d5e575fc27d4bce657ddb766), [`1ccf0da`](https://github.com/conciv-dev/conciv/commit/1ccf0da37a7bdbda88a9720e6084224558d6cf16), [`a461d6e`](https://github.com/conciv-dev/conciv/commit/a461d6e7a178a896d4ac4aa6ba2cdc2b4952d603), [`5dcbce8`](https://github.com/conciv-dev/conciv/commit/5dcbce875ed344a62f155c4a5fb05515607f8faa), [`77c92df`](https://github.com/conciv-dev/conciv/commit/77c92df3fb51b611573633eef0108268c79ec7b7), [`d23fe22`](https://github.com/conciv-dev/conciv/commit/d23fe221b24c1954bacfb991fe4d15736212411a), [`2405cd4`](https://github.com/conciv-dev/conciv/commit/2405cd42f6311a54071c314496f3ba8d7ae95f59), [`871671a`](https://github.com/conciv-dev/conciv/commit/871671abea56d7d9599d2fcb94381cf18dd7b209), [`88c126a`](https://github.com/conciv-dev/conciv/commit/88c126afc5ad556573f4e5fa05ec37edebb3bca4), [`8e83a4d`](https://github.com/conciv-dev/conciv/commit/8e83a4db884df9b7a522db926d9fbe0ef26bff01), [`8e83a4d`](https://github.com/conciv-dev/conciv/commit/8e83a4db884df9b7a522db926d9fbe0ef26bff01), [`a96fe4c`](https://github.com/conciv-dev/conciv/commit/a96fe4c305894c830a9c457f6e8392b4f1bea9d6), [`0ab97e3`](https://github.com/conciv-dev/conciv/commit/0ab97e3f7db952f4163d2d9869ff0d45adad0881), [`7aa529f`](https://github.com/conciv-dev/conciv/commit/7aa529fd5f8d89e66a9cd0dcc7300317b97f6e8d), [`bbbc0aa`](https://github.com/conciv-dev/conciv/commit/bbbc0aa01015f28bc4d251215465b639c95f63c2), [`17d57f6`](https://github.com/conciv-dev/conciv/commit/17d57f6c2f1375ed36bb9798e7945a1a703789e7), [`680c33c`](https://github.com/conciv-dev/conciv/commit/680c33c7ba9561604028c77014fb1fbbe7b1d55c), [`680c33c`](https://github.com/conciv-dev/conciv/commit/680c33c7ba9561604028c77014fb1fbbe7b1d55c), [`46aad61`](https://github.com/conciv-dev/conciv/commit/46aad619cac246916bb455d1320804ad4615572f), [`e189130`](https://github.com/conciv-dev/conciv/commit/e189130cf7634678e953a6404420c46bd8727f16), [`f7f722b`](https://github.com/conciv-dev/conciv/commit/f7f722b264979cadd09d739907f2d8a2c37a417d), [`17d57f6`](https://github.com/conciv-dev/conciv/commit/17d57f6c2f1375ed36bb9798e7945a1a703789e7), [`55f3e87`](https://github.com/conciv-dev/conciv/commit/55f3e87ee8894853ad352363bcbe6e80c3666c33), [`0a7cf3b`](https://github.com/conciv-dev/conciv/commit/0a7cf3bd9290909f02ed994a4f3540a66ab09dcb), [`1ce19f1`](https://github.com/conciv-dev/conciv/commit/1ce19f17450df5bcb1a8f689f0e0faab56a7f44b), [`59ea0c2`](https://github.com/conciv-dev/conciv/commit/59ea0c2481ff01aefcc1b566839374852bae7c97), [`89f85b7`](https://github.com/conciv-dev/conciv/commit/89f85b7d65162b320b25833e16e05cd8554332bd), [`9bba78e`](https://github.com/conciv-dev/conciv/commit/9bba78e540ece77afa552cc549e4ed5dfabe9deb), [`d456789`](https://github.com/conciv-dev/conciv/commit/d456789c0a4f33385120cb1d5d67a71f8f8d8238), [`15c851a`](https://github.com/conciv-dev/conciv/commit/15c851add6071aab439073dd36c6d2a5cddc0f41), [`55f3e87`](https://github.com/conciv-dev/conciv/commit/55f3e87ee8894853ad352363bcbe6e80c3666c33), [`d041978`](https://github.com/conciv-dev/conciv/commit/d041978c739497ba6920756bb7be466b6bd07589), [`968dea8`](https://github.com/conciv-dev/conciv/commit/968dea89cff6c10d43cdc80be38210d404a378ba), [`2c12a2b`](https://github.com/conciv-dev/conciv/commit/2c12a2bdd69de74e98108b0b585ef9825326437e), [`091978f`](https://github.com/conciv-dev/conciv/commit/091978f5110f1f032131aea4d846acebd352c6db), [`c68010b`](https://github.com/conciv-dev/conciv/commit/c68010bfbd01c891359a0bb7463eb5326f4a90b2), [`59acc19`](https://github.com/conciv-dev/conciv/commit/59acc195544192991252a8e07b5d6f07b639ee72), [`90a666f`](https://github.com/conciv-dev/conciv/commit/90a666feee0f0143ffe7fd326a49cde27ac0e576), [`1e78b33`](https://github.com/conciv-dev/conciv/commit/1e78b3371a2445c01dc75e3a0d76f132df3b3150), [`a82efd5`](https://github.com/conciv-dev/conciv/commit/a82efd58d15b56240fb838a871bb8df4704c3c12), [`3e964a9`](https://github.com/conciv-dev/conciv/commit/3e964a9813785792d7bf006660c841d4c79d6fa0), [`d5a802b`](https://github.com/conciv-dev/conciv/commit/d5a802b6ca463e28aecd19712204def32603e8f5), [`5f39942`](https://github.com/conciv-dev/conciv/commit/5f399427ed22800a698902da103605455f2104f7), [`038aca6`](https://github.com/conciv-dev/conciv/commit/038aca67adec7ddeae71d0dc52c406068586d451), [`fc81af0`](https://github.com/conciv-dev/conciv/commit/fc81af0f015246fbd1c434b088f9181bfd7675d8), [`1030ed4`](https://github.com/conciv-dev/conciv/commit/1030ed45536bde229d4bb86307d526a5a7cc7a2e), [`680c33c`](https://github.com/conciv-dev/conciv/commit/680c33c7ba9561604028c77014fb1fbbe7b1d55c), [`a309177`](https://github.com/conciv-dev/conciv/commit/a3091775af2f9b58660b51ae0baaa4cfdd8f66e0), [`9b6e7ef`](https://github.com/conciv-dev/conciv/commit/9b6e7efa8fd43b2b284b9722d566800e5345acf5), [`ffe229e`](https://github.com/conciv-dev/conciv/commit/ffe229efd8199f143d00246607a13024e1f31cac), [`55f3e87`](https://github.com/conciv-dev/conciv/commit/55f3e87ee8894853ad352363bcbe6e80c3666c33), [`279827c`](https://github.com/conciv-dev/conciv/commit/279827c5c86113e07fb769cb8820c1e683cb2118), [`f7a7b7e`](https://github.com/conciv-dev/conciv/commit/f7a7b7e545dfd83a531552031243b9c53ee85df1), [`8bf27bf`](https://github.com/conciv-dev/conciv/commit/8bf27bf152459e0381a526be3d0c5316d9240e50), [`4d0b511`](https://github.com/conciv-dev/conciv/commit/4d0b51195e8a27d5dcbe09f12d8ea51c4f038d9d), [`ab99762`](https://github.com/conciv-dev/conciv/commit/ab99762b4b51e37cb517c51f3e65a78bb1c25068), [`55e381a`](https://github.com/conciv-dev/conciv/commit/55e381aef68c94e1509f2d7114e8609b472ed9d6), [`02e03ac`](https://github.com/conciv-dev/conciv/commit/02e03ace7f819f3456403187a167733c45e718c9), [`365a8ae`](https://github.com/conciv-dev/conciv/commit/365a8aee102750c6a446d5bb4b3731064c2f2988), [`8e83a4d`](https://github.com/conciv-dev/conciv/commit/8e83a4db884df9b7a522db926d9fbe0ef26bff01), [`dbb6f80`](https://github.com/conciv-dev/conciv/commit/dbb6f801cc8e3ce631d51a63d47ebfc95fa136b3), [`ce7f05a`](https://github.com/conciv-dev/conciv/commit/ce7f05a18462cad81e1f76c8c0fe9afbde1022c5), [`e7df27a`](https://github.com/conciv-dev/conciv/commit/e7df27acce96427e5e897659af5da1af4c0b535a), [`5aa3098`](https://github.com/conciv-dev/conciv/commit/5aa3098491a01099dfd5590b4af23a0b698a03bd), [`79bb931`](https://github.com/conciv-dev/conciv/commit/79bb9312f96024d699efa6af3a8b9876134dea2d), [`b7c1d4f`](https://github.com/conciv-dev/conciv/commit/b7c1d4f1e2f7496a1f5abd615d1d3ca6651dc678), [`4d0b511`](https://github.com/conciv-dev/conciv/commit/4d0b51195e8a27d5dcbe09f12d8ea51c4f038d9d), [`c365881`](https://github.com/conciv-dev/conciv/commit/c3658815bab141b76f6928c6263793946231bdaa), [`c365881`](https://github.com/conciv-dev/conciv/commit/c3658815bab141b76f6928c6263793946231bdaa), [`573a2f2`](https://github.com/conciv-dev/conciv/commit/573a2f2361f8211c418545235e6516471a83be7d), [`f6ca354`](https://github.com/conciv-dev/conciv/commit/f6ca354dab51ae2d4e1525aebbd1e975e59eae7a), [`1ce9494`](https://github.com/conciv-dev/conciv/commit/1ce9494c225eef16865aab70bc254b404fe6c05f), [`4580612`](https://github.com/conciv-dev/conciv/commit/458061261a87aea92621fff71b01dbfd1b0e994e), [`7f2513a`](https://github.com/conciv-dev/conciv/commit/7f2513afc16022659029c7aa4d257ae060ce6a7a), [`2efd173`](https://github.com/conciv-dev/conciv/commit/2efd1737ef376d22dce84104af1f23f43fa1e5c1), [`55f3e87`](https://github.com/conciv-dev/conciv/commit/55f3e87ee8894853ad352363bcbe6e80c3666c33)]:
  - @conciv/types@0.0.26
  - @conciv/errors@0.0.26
  - @conciv/ui-kit-system@0.0.26

## 0.0.25

### Patch Changes

- [#1217](https://github.com/conciv-dev/conciv/pull/1217) [`74d3b55`](https://github.com/conciv-dev/conciv/commit/74d3b550f749a7beb5fade7d735d7a41caf8ad41) Thanks [@omridevk](https://github.com/omridevk)! - Every library builds with tsdown, as devframe builds its packages; Vite builds only the app bundles (the widget, the
  shell and the plugins' `./plugin-experimental` bundles). A library's `dependencies` and `peerDependencies` stay
  external, so some kits now import packages they used to bundle. `@conciv/unplugin` depends on `@conciv/protocol`.

- [#1210](https://github.com/conciv-dev/conciv/pull/1210) [`1e1c3e5`](https://github.com/conciv-dev/conciv/commit/1e1c3e51d7e1adeb709b54136f5d3e3e2f8d3243) Thanks [@omridevk](https://github.com/omridevk)! - Every error conciv makes now comes from an evlog error catalog, with a stable code, a plain message and, where
  someone can act on it, a why and a fix. The core catalogs live in one new package, @conciv/errors, so packages
  compare codes without importing each other; each plugin keeps its own catalog, and the app provides @conciv/errors
  to plugins. Plugin.define accepts any Error, so a plugin fails its entry with its own catalog error; a plugin that
  fails to load reports its code, message and fix. Error screens, the run error row, toasts and plugin load errors show
  the fix when the error carries one, and the conciv-try CLI prints a failure as its code and message, then its why and
  fix only when they are set.

  Codes that reach agents and the widget change with it: an outside run without a tab answers `ai.NO_TAB` (was
  `NO_TAB`), a send to a deleted session fails with `session.DELETED` (was `session_deleted`), a code-mode tool error
  reaches the agent as `<code>: message` with its full catalog code, and the widget shows the engine's fix for an rpc
  error. The protocol's `ValueTooLargeError` is gone: an oversized instruction entry fails with
  `instructions.VALUE_TOO_LARGE`.

- [#1212](https://github.com/conciv-dev/conciv/pull/1212) [`1237734`](https://github.com/conciv-dev/conciv/commit/1237734bce516783f7dbc4f40e6ef2c8fba4765d) Thanks [@omridevk](https://github.com/omridevk)! - Every package builds with Vite: one shared library build in `@internal/vite-config` (Vite environments, `rolldown-plugin-dts` for the declarations). tsdown and the separate `tsc` declaration step are gone. Libraries with several entries ship one file per module, so no declaration chunk sits outside `exports`. `experimental()` configures only the `client` environment.
- Updated dependencies [[`74d3b55`](https://github.com/conciv-dev/conciv/commit/74d3b550f749a7beb5fade7d735d7a41caf8ad41), [`ffb91f8`](https://github.com/conciv-dev/conciv/commit/ffb91f8e745efb2bdac7a898fba1b597a3b527ee), [`1e1c3e5`](https://github.com/conciv-dev/conciv/commit/1e1c3e51d7e1adeb709b54136f5d3e3e2f8d3243), [`1173bd1`](https://github.com/conciv-dev/conciv/commit/1173bd1df39283754eae2b9e3f420ba33777941a), [`9d9166b`](https://github.com/conciv-dev/conciv/commit/9d9166bd4cc8ca109b2df2bd734d04669d732b23), [`1237734`](https://github.com/conciv-dev/conciv/commit/1237734bce516783f7dbc4f40e6ef2c8fba4765d)]:
  - @conciv/errors@0.0.25
  - @conciv/types@0.0.25

## 0.0.24

### Patch Changes

- Updated dependencies []:
  - @conciv/types@0.0.24

## 0.0.23

### Patch Changes

- [`0bc80ef`](https://github.com/conciv-dev/conciv/commit/0bc80ef1b0ded255ab9e66a84baf6b5724f2d59f) Thanks [@omridevk](https://github.com/omridevk)! - Leftovers of the old extension system are gone: the Combobox `ModelSelector`, the permission expiry chip, the terminal rail and `inject`, the dialog `layer` prop and `DialogApi`, `StagedGrab`, the `./tokens` subpath and the window React bridge global.

- [#1065](https://github.com/conciv-dev/conciv/pull/1065) [`c06ff3c`](https://github.com/conciv-dev/conciv/commit/c06ff3ce195cb11640638f820d4c017ed4312f62) Thanks [@omridevk](https://github.com/omridevk)! - Opening the Terminal tab no longer pulls focus from a control you already clicked, such as the model picker.

- [#1061](https://github.com/conciv-dev/conciv/pull/1061) [`aa03dba`](https://github.com/conciv-dev/conciv/commit/aa03dba9033d935292509f863ae20775d4fc6cb4) Thanks [@omridevk](https://github.com/omridevk)! - Terminal text stays inside the pane's inset: lines wrap before the right edge, and the right inset matches the left.

- [#1089](https://github.com/conciv-dev/conciv/pull/1089) [`cd708e4`](https://github.com/conciv-dev/conciv/commit/cd708e453045126e0aea89bbfa24de045643292b) Thanks [@omridevk](https://github.com/omridevk)! - The session terminal rides the rpc socket. `experimental.persistentPty.output({ptyId, cursor?})` streams the terminal: it replays from the cursor in 64 KiB pieces, sends `{type: 'meta', cursor}` with the absolute cursor, then live output, and every output item carries its cursor so a resubscribe never repeats output. `write`, `resize` and `inject` drive it. `connectToken` and the `/api/experimental/persistent-pty/:ptyId/connect` socket are gone: `create` admits the caller's origin and the other terminal calls refuse any origin it never admitted. A stream whose reader stops reading gets `SLOW_CONSUMER` once the rpc socket holds 8 MiB it has not sent, instead of the engine buffering for it. `createTerminalModel` takes the `transport` its session runs over.

- [#1034](https://github.com/conciv-dev/conciv/pull/1034) [`502471e`](https://github.com/conciv-dev/conciv/commit/502471e1ab0cbd0cc3cc8eca2df1f6a056720563) Thanks [@omridevk](https://github.com/omridevk)! - The terminal screen fits to a new size in the animation frame after the resize is observed, not inside the observer callback, so a fit that changes the screen's own size no longer makes the browser report "ResizeObserver loop completed with undelivered notifications".

- [#1073](https://github.com/conciv-dev/conciv/pull/1073) [`66d8783`](https://github.com/conciv-dev/conciv/commit/66d8783229541cd71e1991732b60bdbee4040143) Thanks [@omridevk](https://github.com/omridevk)! - The built-in terminal is painted in the chat pane's own color, edge to edge, with no grey box inside it in light mode.

- [#1034](https://github.com/conciv-dev/conciv/pull/1034) [`502471e`](https://github.com/conciv-dev/conciv/commit/502471e1ab0cbd0cc3cc8eca2df1f6a056720563) Thanks [@omridevk](https://github.com/omridevk)! - The terminal root fills its parent's width and may shrink below its content, so a terminal inside a container that sizes to its content no longer narrows by one scrollbar width on every fit until it is two columns wide. The root and the overlay anchors are laid out with UnoCSS classes instead of inline styles.

- [#1029](https://github.com/conciv-dev/conciv/pull/1029) [`6bca3ec`](https://github.com/conciv-dev/conciv/commit/6bca3ecc90ec1e16be822cf759f39e9a7e7d9fce) Thanks [@omridevk](https://github.com/omridevk)! - The terminal starts at the top of its pane: the resumed-session line is the first row instead of sitting under a blank one, and the terminal keeps the same inset around its text as opencode's.

- [#1034](https://github.com/conciv-dev/conciv/pull/1034) [`502471e`](https://github.com/conciv-dev/conciv/commit/502471e1ab0cbd0cc3cc8eca2df1f6a056720563) Thanks [@omridevk](https://github.com/omridevk)! - The terminal connects, and reconnects after a dropped connection, only once its screen is at least two rows and two columns, so a panel shrunk to one row while the connection drops reopens when it grows again instead of failing. A screen wider or taller than 500 cells fits at 500, and a resize is sent only for a size the engine takes.
- Updated dependencies [[`c24fe17`](https://github.com/conciv-dev/conciv/commit/c24fe171ca1c26648c3f4336f8656c2c800fc7a8), [`43df79d`](https://github.com/conciv-dev/conciv/commit/43df79d6adcac74792f8b989615001a7844cfe0d), [`bbdb3ca`](https://github.com/conciv-dev/conciv/commit/bbdb3cad53c14631669b7e29f367df71e95b1344), [`29ee008`](https://github.com/conciv-dev/conciv/commit/29ee0087b9048df5b6f75ae69715b0c9b56b0643), [`6664a1e`](https://github.com/conciv-dev/conciv/commit/6664a1e59b7e11930cd783b8c77e777a9f56b811), [`4e7e593`](https://github.com/conciv-dev/conciv/commit/4e7e5931c68dbe82f82930e1f358ab252c484d23), [`1feae4a`](https://github.com/conciv-dev/conciv/commit/1feae4aefa390212f63d656a9ad718d4b23a1be9), [`f556a2d`](https://github.com/conciv-dev/conciv/commit/f556a2de74b771b144329a88d9270a1ed4a2a2ae), [`b27ba9d`](https://github.com/conciv-dev/conciv/commit/b27ba9d3e787c376d7a90ed7eb3eb8f7616f9ccd), [`fcba070`](https://github.com/conciv-dev/conciv/commit/fcba07081e1a4646cd907549728417e88523b7b5), [`26d4021`](https://github.com/conciv-dev/conciv/commit/26d402137561bad75c633c8d51993b1da4ba1a82), [`4838e56`](https://github.com/conciv-dev/conciv/commit/4838e56446c33acb7f8e9005e02be9f307bda980), [`15cc7ed`](https://github.com/conciv-dev/conciv/commit/15cc7ed773ab889319370b8070426756d6cf98bb), [`2fc1fef`](https://github.com/conciv-dev/conciv/commit/2fc1fefe38cc24c32910598d627745a6d2f2f48f), [`6d82c57`](https://github.com/conciv-dev/conciv/commit/6d82c5741fd8096c2b554286b7045511ac62a3db), [`fea0ff2`](https://github.com/conciv-dev/conciv/commit/fea0ff2139caf552838a0ed4f4b2f8bf6fd3563d), [`95a6136`](https://github.com/conciv-dev/conciv/commit/95a61369984b6c93529156d13ec8fdb73c2bc723), [`a3312e3`](https://github.com/conciv-dev/conciv/commit/a3312e303cb721b782442cdb952b10b5c348ec50), [`23d0787`](https://github.com/conciv-dev/conciv/commit/23d078759618f08b80223d26187abb7b2fc5843f), [`671870f`](https://github.com/conciv-dev/conciv/commit/671870f6aa0332c4e2fde31cfe5f77c9ccfebefa), [`26a5892`](https://github.com/conciv-dev/conciv/commit/26a58920ba1d6a87eae3f3220fcfa52c8ca86c93), [`6664a1e`](https://github.com/conciv-dev/conciv/commit/6664a1e59b7e11930cd783b8c77e777a9f56b811), [`26a5892`](https://github.com/conciv-dev/conciv/commit/26a58920ba1d6a87eae3f3220fcfa52c8ca86c93), [`33345d3`](https://github.com/conciv-dev/conciv/commit/33345d3bbc25419086a899a36f96991ae37a59ae), [`bbea2a1`](https://github.com/conciv-dev/conciv/commit/bbea2a1d9e492a6b2cd72d8fa97a6ed67605318b), [`fad5a3c`](https://github.com/conciv-dev/conciv/commit/fad5a3cf2f02e10db265c7bf5cebdef0ef97f6af), [`8690874`](https://github.com/conciv-dev/conciv/commit/869087424d55eb15e5b623314569e7ecefbf6b5a), [`43df79d`](https://github.com/conciv-dev/conciv/commit/43df79d6adcac74792f8b989615001a7844cfe0d), [`25ec2d8`](https://github.com/conciv-dev/conciv/commit/25ec2d81d4559a6afdf531b8fbae38d561eb9656), [`6d5d306`](https://github.com/conciv-dev/conciv/commit/6d5d306e1133aecf64d2ddb4351b7468e1f2d26b), [`4a710d4`](https://github.com/conciv-dev/conciv/commit/4a710d475e8975be8162a2740884c69d1e03231d), [`e5d82a7`](https://github.com/conciv-dev/conciv/commit/e5d82a71473c2f99dd98428345607ad769c5cba1), [`93fa1ac`](https://github.com/conciv-dev/conciv/commit/93fa1acac79cf1e5610a4368d984dd81c52e0971), [`304b057`](https://github.com/conciv-dev/conciv/commit/304b0571d91cf3a814df3b735798530626ef8607), [`edc5e42`](https://github.com/conciv-dev/conciv/commit/edc5e42998d5dbd33ebe4b1aba7e4e72c4905390), [`215bcb7`](https://github.com/conciv-dev/conciv/commit/215bcb7ecefe54691fbadb1f8c547001a4266028), [`71a6bb9`](https://github.com/conciv-dev/conciv/commit/71a6bb92305b9b93f3a191c078295c0d4412df80), [`9341c70`](https://github.com/conciv-dev/conciv/commit/9341c70f3c7c0255281d24ec92ed12879fd9396d), [`42d787a`](https://github.com/conciv-dev/conciv/commit/42d787a6cfa7e2ba6354291998665637d0813580), [`f556a2d`](https://github.com/conciv-dev/conciv/commit/f556a2de74b771b144329a88d9270a1ed4a2a2ae), [`7ef3472`](https://github.com/conciv-dev/conciv/commit/7ef3472787f26155c38128c2a1b8ffcec8ff5bf3), [`eaa4b2a`](https://github.com/conciv-dev/conciv/commit/eaa4b2a94f44bbfeb14b6a85b343cd16a9c2d743), [`7596ab6`](https://github.com/conciv-dev/conciv/commit/7596ab6d8d314343585424f539198cd1d3ec5e5f), [`6664a1e`](https://github.com/conciv-dev/conciv/commit/6664a1e59b7e11930cd783b8c77e777a9f56b811), [`f9a91b4`](https://github.com/conciv-dev/conciv/commit/f9a91b4fb3565fdf2b3ef46833c4c7d3f36b826c), [`43df79d`](https://github.com/conciv-dev/conciv/commit/43df79d6adcac74792f8b989615001a7844cfe0d), [`4838e56`](https://github.com/conciv-dev/conciv/commit/4838e56446c33acb7f8e9005e02be9f307bda980), [`dde5705`](https://github.com/conciv-dev/conciv/commit/dde5705b3b869629ad135f58b438d5c9f5c0a070), [`bb8f33c`](https://github.com/conciv-dev/conciv/commit/bb8f33cb1ddb69d8453d6eb5f8366a04f37e1378), [`63da39e`](https://github.com/conciv-dev/conciv/commit/63da39e4cc44b03dae8923b3f6d2a50a736662be), [`adfc6d7`](https://github.com/conciv-dev/conciv/commit/adfc6d789db2a8f2f12c50eb850e030d112b6369), [`bf9bac4`](https://github.com/conciv-dev/conciv/commit/bf9bac4966a6425d51a0367af435906cad9d857f), [`4c8bdd8`](https://github.com/conciv-dev/conciv/commit/4c8bdd83a42886282e64a379adb10e4570d1190d), [`26a5892`](https://github.com/conciv-dev/conciv/commit/26a58920ba1d6a87eae3f3220fcfa52c8ca86c93), [`e4edcfb`](https://github.com/conciv-dev/conciv/commit/e4edcfbf56dea09af0261d74e30b85d4ddbadce4)]:
  - @conciv/types@0.0.23

## 0.0.22

### Patch Changes

- Updated dependencies [[`5af74ae`](https://github.com/conciv-dev/conciv/commit/5af74ae55b8e53b0b0e51c598d8d05a3b477b679), [`68087cd`](https://github.com/conciv-dev/conciv/commit/68087cdb0a6ed0e42e454315dba7b6c99f2e7127), [`0ff249d`](https://github.com/conciv-dev/conciv/commit/0ff249d2a4fd84fb3325d150ce48b061bfdcbe0b), [`68087cd`](https://github.com/conciv-dev/conciv/commit/68087cdb0a6ed0e42e454315dba7b6c99f2e7127), [`bbc5760`](https://github.com/conciv-dev/conciv/commit/bbc57606fd20f68b991cb04690fa42ce99c7cafd), [`913bf6e`](https://github.com/conciv-dev/conciv/commit/913bf6e383d82ac9b96df4e723909bde74a5a41c), [`550d871`](https://github.com/conciv-dev/conciv/commit/550d8718dc7aa496bc2c42dd7495a5dd6436abde), [`238ccf4`](https://github.com/conciv-dev/conciv/commit/238ccf4fca0ff9e135bf130f1a32f537cad416a8), [`2721b7c`](https://github.com/conciv-dev/conciv/commit/2721b7cb943e4bfdedc5ae12024d2ed0f6c60ca2), [`ef77625`](https://github.com/conciv-dev/conciv/commit/ef7762536509fb2eb2000908ae91ca98f50a9ab6), [`6d78e3d`](https://github.com/conciv-dev/conciv/commit/6d78e3d61a2daaa2f27d27c7be5c0634a9d37b09)]:
  - @conciv/protocol@0.0.22

## 0.0.21

### Patch Changes

- Updated dependencies [[`060d32a`](https://github.com/conciv-dev/conciv/commit/060d32a66de6929c085a431a9676ac3759e6ff4c)]:
  - @conciv/protocol@0.0.21

## 0.0.20

### Patch Changes

- [#597](https://github.com/conciv-dev/conciv/pull/597) [`d07737b`](https://github.com/conciv-dev/conciv/commit/d07737b093afd7e373ca7abd7c918cc572bd83d6) Thanks [@omridevk](https://github.com/omridevk)! - Share one Solid library build config across the three Solid libraries, and externalize `@tanstack/solid-pacer` from `@conciv/solid-diffs` so a host that already loads the pacer runtime does not get a second copy inside the diff bundle.
- Updated dependencies [[`ec28181`](https://github.com/conciv-dev/conciv/commit/ec28181dc8b49c979e6bd36284eb7148bee092f3), [`d07737b`](https://github.com/conciv-dev/conciv/commit/d07737b093afd7e373ca7abd7c918cc572bd83d6), [`d07737b`](https://github.com/conciv-dev/conciv/commit/d07737b093afd7e373ca7abd7c918cc572bd83d6), [`d07737b`](https://github.com/conciv-dev/conciv/commit/d07737b093afd7e373ca7abd7c918cc572bd83d6), [`d07737b`](https://github.com/conciv-dev/conciv/commit/d07737b093afd7e373ca7abd7c918cc572bd83d6), [`d07737b`](https://github.com/conciv-dev/conciv/commit/d07737b093afd7e373ca7abd7c918cc572bd83d6), [`d07737b`](https://github.com/conciv-dev/conciv/commit/d07737b093afd7e373ca7abd7c918cc572bd83d6), [`d23d7c8`](https://github.com/conciv-dev/conciv/commit/d23d7c820af745fd87c4048a2d089c9d995f664a), [`d07737b`](https://github.com/conciv-dev/conciv/commit/d07737b093afd7e373ca7abd7c918cc572bd83d6), [`d07737b`](https://github.com/conciv-dev/conciv/commit/d07737b093afd7e373ca7abd7c918cc572bd83d6)]:
  - @conciv/protocol@0.0.20

## 0.0.19

### Patch Changes

- Updated dependencies []:
  - @conciv/protocol@0.0.19

## 0.0.18

### Patch Changes

- Updated dependencies [[`cf49d70`](https://github.com/conciv-dev/conciv/commit/cf49d70082aae2cad1a885d499afa4f735b6bddd)]:
  - @conciv/protocol@0.0.18

## 0.0.17

### Patch Changes

- Updated dependencies []:
  - @conciv/protocol@0.0.17

## 0.0.16

### Patch Changes

- Updated dependencies [[`85ad5da`](https://github.com/conciv-dev/conciv/commit/85ad5da09b83fa1a263578620d9ad2054b6eea1b)]:
  - @conciv/protocol@0.0.16

## 0.0.15

### Patch Changes

- Updated dependencies []:
  - @conciv/protocol@0.0.15

## 0.0.14

### Patch Changes

- [#95](https://github.com/conciv-dev/conciv/pull/95) [`d2c4867`](https://github.com/conciv-dev/conciv/commit/d2c48671ddf47815e6453c1f5997a07e0b7cbae7) Thanks [@omridevk](https://github.com/omridevk)! - Drop the test-only backdoors from the terminal public surface: `TerminalModel.__testReceiveControl` and the `HTMLDivElement.__concivTerminal` global augmentation are gone. Control-frame behaviour (exit, error, busy) is now covered by tests that drive a real WebSocket server through the normal socket path instead of injecting frames directly.

- Updated dependencies []:
  - @conciv/protocol@0.0.14

## 0.0.13

### Patch Changes

- Updated dependencies [[`73c451e`](https://github.com/conciv-dev/conciv/commit/73c451e8d4175732a0e3f421300bda19b8dcf45c)]:
  - @conciv/protocol@0.0.13

## 0.0.12

### Patch Changes

- Updated dependencies []:
  - @conciv/protocol@0.0.12

## 0.0.11

### Patch Changes

- Updated dependencies []:
  - @conciv/protocol@0.0.11

## 0.0.10

### Patch Changes

- Updated dependencies []:
  - @conciv/protocol@0.0.10

## 0.0.9

### Patch Changes

- Updated dependencies []:
  - @conciv/protocol@0.0.9

## 0.0.8

### Patch Changes

- [#55](https://github.com/conciv-dev/conciv/pull/55) [`05dd101`](https://github.com/conciv-dev/conciv/commit/05dd101ff9401cbdfd5545cffa63f4bb3cfd2fbf) Thanks [@omridevk](https://github.com/omridevk)! - Client/server now talk over a single typed oRPC contract (`@conciv/contract`), with persistence extracted into `@conciv/db`; the remaining bespoke HTTP surface is limited to the MCP route and the terminal WebSocket.

  The server stack moved from h3/srvx to hono behind one `@conciv/serve` wrapper for `@hono/node-server`, and the extension bundler was split out of the vite plugin into a standalone `@conciv/extension-compiler`.

  The terminal gains a narrative activity rail (a resizable, open-by-default timeline of session activity), and the pty now spawns at the attaching client's fitted size instead of bouncing through a fixed geometry on every attach.

- Updated dependencies []:
  - @conciv/protocol@0.0.8

## 0.0.7

### Patch Changes

- Updated dependencies []:
  - @conciv/protocol@0.0.7
