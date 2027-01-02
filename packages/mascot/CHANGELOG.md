# @conciv/mascot

## 0.0.27

### Patch Changes

- Updated dependencies [[`e697dd3`](https://github.com/conciv-dev/conciv/commit/e697dd354b76febb37065d5c9fcf111ed6ee9262), [`556a9a4`](https://github.com/conciv-dev/conciv/commit/556a9a4111ff6a3a96d4b5059730d4f8bf5ca29e), [`b8a0705`](https://github.com/conciv-dev/conciv/commit/b8a0705efd9cb9b144ca916e7bb1747255ede98c), [`ea5cac7`](https://github.com/conciv-dev/conciv/commit/ea5cac7261d13ffb4d2792b2d1c9aa7ee5b5ee6b), [`5d991ff`](https://github.com/conciv-dev/conciv/commit/5d991ffa72b05ba338f99f8bbd1847cb9c0d2adc)]:
  - @conciv/errors@0.0.27

## 0.0.26

### Patch Changes

- [#1497](https://github.com/conciv-dev/conciv/pull/1497) [`a395caf`](https://github.com/conciv-dev/conciv/commit/a395caf6fdd991a9ce02115d667c6924c3d68c5b) Thanks [@omridevk](https://github.com/omridevk)! - The binary digits follow the robot when it moves: before each digit leaves, the emitter re-reads the room and re-plans if the robot or the obstacle moved, so a panel that opens while the agent works no longer sends the digits a panel's width across the page. Every digit now moves at the plain rise's speed (54px in 2.2s), so a flight lasts its path length over that speed and long flights stream evenly. A lane more than one run away never wins, so the digits never crawl to a far edge; with no open lane they take a short run toward the roomier side, and inside a panel that holds the robot (docked left, top or bottom, or the phone sheet) that run drifts down into the empty space beside the mascot instead of over the controls. A short run that would brush the bottom of a floating panel above the robot slopes down beside the mascot the same way.

- [#1580](https://github.com/conciv-dev/conciv/pull/1580) [`9b6e7ef`](https://github.com/conciv-dev/conciv/commit/9b6e7efa8fd43b2b284b9722d566800e5345acf5) Thanks [@omridevk](https://github.com/omridevk)! - Icons are as big as their text: every Lucide icon is `1em` square, and icons no longer carry a pixel size or a size class. The kit `Icon` and the plugin API's `ui.Icon` no longer take `size`.

  Spacing and sizes use fewer numbers: every padding, gap, inset, translate, width and height that sat between two common steps moves to the nearest one, so a few paddings, gaps and popup widths shift by a pixel or a few.

  The launcher's robot sits a little higher in its button, halfway between the whole drawing centred and its head centred; `robotSkin` gains `headFractions`, the head's top and bottom as fractions of the drawing, for that. The launcher's "Unauthorized" label holds its warning icon, which fades in as the label opens, and the corner badge fades where it rests.

- Updated dependencies [[`47c3964`](https://github.com/conciv-dev/conciv/commit/47c3964949144487b7c222509a89f30fbc4ece33), [`6ae8d11`](https://github.com/conciv-dev/conciv/commit/6ae8d11a2bce507dcfbc06d8ac0571cba28461e0), [`5964065`](https://github.com/conciv-dev/conciv/commit/5964065162b0d518191040f8e7c5f33778ab3034), [`b6b8632`](https://github.com/conciv-dev/conciv/commit/b6b86321323217f9d53aa6b24eb30f452f2f36fd), [`d61feb6`](https://github.com/conciv-dev/conciv/commit/d61feb60ab55ef7a10b155bbaecdea01ffa84d3f), [`8475d65`](https://github.com/conciv-dev/conciv/commit/8475d6554abbacd5571d8048214d443238ad49b5), [`5dcbce8`](https://github.com/conciv-dev/conciv/commit/5dcbce875ed344a62f155c4a5fb05515607f8faa), [`871671a`](https://github.com/conciv-dev/conciv/commit/871671abea56d7d9599d2fcb94381cf18dd7b209), [`88c126a`](https://github.com/conciv-dev/conciv/commit/88c126afc5ad556573f4e5fa05ec37edebb3bca4), [`8e83a4d`](https://github.com/conciv-dev/conciv/commit/8e83a4db884df9b7a522db926d9fbe0ef26bff01), [`17d57f6`](https://github.com/conciv-dev/conciv/commit/17d57f6c2f1375ed36bb9798e7945a1a703789e7), [`e189130`](https://github.com/conciv-dev/conciv/commit/e189130cf7634678e953a6404420c46bd8727f16), [`f7f722b`](https://github.com/conciv-dev/conciv/commit/f7f722b264979cadd09d739907f2d8a2c37a417d), [`17d57f6`](https://github.com/conciv-dev/conciv/commit/17d57f6c2f1375ed36bb9798e7945a1a703789e7), [`55f3e87`](https://github.com/conciv-dev/conciv/commit/55f3e87ee8894853ad352363bcbe6e80c3666c33), [`9bba78e`](https://github.com/conciv-dev/conciv/commit/9bba78e540ece77afa552cc549e4ed5dfabe9deb), [`d041978`](https://github.com/conciv-dev/conciv/commit/d041978c739497ba6920756bb7be466b6bd07589), [`968dea8`](https://github.com/conciv-dev/conciv/commit/968dea89cff6c10d43cdc80be38210d404a378ba), [`59acc19`](https://github.com/conciv-dev/conciv/commit/59acc195544192991252a8e07b5d6f07b639ee72), [`90a666f`](https://github.com/conciv-dev/conciv/commit/90a666feee0f0143ffe7fd326a49cde27ac0e576), [`1e78b33`](https://github.com/conciv-dev/conciv/commit/1e78b3371a2445c01dc75e3a0d76f132df3b3150), [`d5a802b`](https://github.com/conciv-dev/conciv/commit/d5a802b6ca463e28aecd19712204def32603e8f5), [`038aca6`](https://github.com/conciv-dev/conciv/commit/038aca67adec7ddeae71d0dc52c406068586d451), [`fc81af0`](https://github.com/conciv-dev/conciv/commit/fc81af0f015246fbd1c434b088f9181bfd7675d8), [`1030ed4`](https://github.com/conciv-dev/conciv/commit/1030ed45536bde229d4bb86307d526a5a7cc7a2e), [`680c33c`](https://github.com/conciv-dev/conciv/commit/680c33c7ba9561604028c77014fb1fbbe7b1d55c), [`a309177`](https://github.com/conciv-dev/conciv/commit/a3091775af2f9b58660b51ae0baaa4cfdd8f66e0), [`55f3e87`](https://github.com/conciv-dev/conciv/commit/55f3e87ee8894853ad352363bcbe6e80c3666c33), [`279827c`](https://github.com/conciv-dev/conciv/commit/279827c5c86113e07fb769cb8820c1e683cb2118), [`02e03ac`](https://github.com/conciv-dev/conciv/commit/02e03ace7f819f3456403187a167733c45e718c9), [`5aa3098`](https://github.com/conciv-dev/conciv/commit/5aa3098491a01099dfd5590b4af23a0b698a03bd), [`4d0b511`](https://github.com/conciv-dev/conciv/commit/4d0b51195e8a27d5dcbe09f12d8ea51c4f038d9d), [`c365881`](https://github.com/conciv-dev/conciv/commit/c3658815bab141b76f6928c6263793946231bdaa), [`573a2f2`](https://github.com/conciv-dev/conciv/commit/573a2f2361f8211c418545235e6516471a83be7d), [`f6ca354`](https://github.com/conciv-dev/conciv/commit/f6ca354dab51ae2d4e1525aebbd1e975e59eae7a), [`1ce9494`](https://github.com/conciv-dev/conciv/commit/1ce9494c225eef16865aab70bc254b404fe6c05f)]:
  - @conciv/errors@0.0.26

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
- Updated dependencies [[`74d3b55`](https://github.com/conciv-dev/conciv/commit/74d3b550f749a7beb5fade7d735d7a41caf8ad41), [`1e1c3e5`](https://github.com/conciv-dev/conciv/commit/1e1c3e51d7e1adeb709b54136f5d3e3e2f8d3243), [`1173bd1`](https://github.com/conciv-dev/conciv/commit/1173bd1df39283754eae2b9e3f420ba33777941a), [`9d9166b`](https://github.com/conciv-dev/conciv/commit/9d9166bd4cc8ca109b2df2bd734d04669d732b23), [`1237734`](https://github.com/conciv-dev/conciv/commit/1237734bce516783f7dbc4f40e6ef2c8fba4765d)]:
  - @conciv/errors@0.0.25

## 0.0.24

No changes in this release.

## 0.0.23

### Patch Changes

- [#1085](https://github.com/conciv-dev/conciv/pull/1085) [`48a2c25`](https://github.com/conciv-dev/conciv/commit/48a2c25d52a8e400f60411ae059c92187337954a) Thanks [@omridevk](https://github.com/omridevk)! - @conciv/solid and @conciv/mascot need Solid 1: their solid-js peer range is now ^1.8 instead of >=1.8, so a Solid 2 app gets a clear peer warning instead of a broken install.

- [#806](https://github.com/conciv-dev/conciv/pull/806) [`0f6f1f4`](https://github.com/conciv-dev/conciv/commit/0f6f1f42530bb65adde3e01884885e65522cf839) Thanks [@omridevk](https://github.com/omridevk)! - The React mascot moves out of `@conciv/mascot` into its own `@conciv/mascot-react` package: import
  `Mascot` from `@conciv/mascot-react` instead of `@conciv/mascot/react`. `@conciv/mascot` drops the
  `./react` subpath and its optional `react`/`react-dom` peers, and gains `./adapter`, the core helpers
  a framework wrapper builds on.

- [#868](https://github.com/conciv-dev/conciv/pull/868) [`fad5a3c`](https://github.com/conciv-dev/conciv/commit/fad5a3cf2f02e10db265c7bf5cebdef0ef97f6af) Thanks [@omridevk](https://github.com/omridevk)! - Names ending in "Of" are gone from conciv code: every function, type and member is named with a verb first that says what it does, and the `conciv/no-of-suffix` lint rule keeps it that way. Renamed public exports: `@conciv/types/chat-event-types` `approvalAskOf` is now `readApprovalAsk` and `approvalSettledOf` is now `readApprovalSettled`; `@conciv/extension` `ConfigOf` is now `InferConfig` and `SettingsOf` is now `InferSettings`; `@conciv/db` `modelOf` is now `readModel`; `@conciv/ui-kit-chat` `parentToolCallIdOf` is now `readParentToolCallId`, and `rowMarkOf` (`@conciv/ui-kit-chat/tools`) is now `resolveRowMark`; `@conciv/ui-kit-chat-tools` `patchTextOf` is now `readPatchText`. Renamed public members: `@conciv/ai/client` `ChatSession.harnessOf` is now `readHarness`, and the `@conciv/ai/server` `drizzleChatStores` option `harnessOf` is now `readHarness`; `@conciv/mascot-react` `MascotContextValue.claimOf` is now `readClaim`; `@conciv/ui-kit-system` `VirtualListProps` `sizeOf` and `keyOf` are now `readSize` and `readKey`.

- [#843](https://github.com/conciv-dev/conciv/pull/843) [`1e9abca`](https://github.com/conciv-dev/conciv/commit/1e9abca9874b798e8ba59df5e1e02392b90a6865) Thanks [@omridevk](https://github.com/omridevk)! - The packed install tests (pack the package, install the tarball like an npm user) run only in the Packed CI workflow, through a `test:packed` script; `pnpm test` never packs. npm publish now waits on that workflow.

## 0.0.22

### Patch Changes

- [#754](https://github.com/conciv-dev/conciv/pull/754) [`a3b5b50`](https://github.com/conciv-dev/conciv/commit/a3b5b5077ae156a96f2abe675d3ac7e3a2eb0a00) Thanks [@omridevk](https://github.com/omridevk)! - The binary emitter takes an `avoid` rectangle (`<Mascot.Binary avoid>` / `configureBinaryEffect({avoid})`), in viewport pixels. With it set, the digits rise to the nearest edge in their way, that rectangle or the top of the viewport, then go around the rectangle's nearer free side and climb along it, or run along the edge when there is no room beside it. A new value retargets the digits already in flight at most once per animation frame. The widget launcher passes the open chat panel's frame, derived from the launcher's position and the panel's measured size, so the robot's digits travel around the panel instead of over its status bar and composer, and follow it while the launcher is dragged or the panel is resized.

## 0.0.21

### Patch Changes

- [#646](https://github.com/conciv-dev/conciv/pull/646) [`71a7483`](https://github.com/conciv-dev/conciv/commit/71a74838dd923c10f8559054495a770f9f8cc0c8) Thanks [@omridevk](https://github.com/omridevk)! - Remove test-only and unused exports from the package surfaces.

## 0.0.20

### Patch Changes

- [#490](https://github.com/conciv-dev/conciv/pull/490) [`d796d1e`](https://github.com/conciv-dev/conciv/commit/d796d1e8a08f86ed9593cadff9748b5d57772cf2) Thanks [@omridevk](https://github.com/omridevk)! - Rebuild the mascot as a component. The package entry is now a framework-free service — `createMascot(config, skin)` with `update`, `registerParts`, `mountEffect`, `unmountEffect`, `connect` and `destroy` — and the legacy `createFabRobotRig` adapter, its `RigState`/`RigLayers`/`FabRobotRig` types and the compat entry are gone. `connect()` hands a host `{style, ref, release}` for the root, each layer and every keyed effect host. `follow` accepts one boolean or per-channel `{eyes, antenna}`, `activity` gates the bob, throb and blink independently, and every art-coupled value (layer images, transform origins, origin and tip fractions, awake pose values, the emitter's reference antenna size) is isolated behind one `MascotSkin` defaulting to `robotSkin`, so an alternate mascot is data rather than code.

  Two compound components ride that service: `@conciv/mascot/solid` and `@conciv/mascot/react`. `<Mascot>` renders the whole robot on its own — head, antenna and eyes on a 44px default stage plus the binary effect — and `<Mascot.Head>`, `<Mascot.Eyes>`, `<Mascot.Antenna>`, `<Mascot.Binary>` and `<Mascot.Effect>` replace the default they name and restore it on unmount. Parts claim their slot on mount, so fragments, conditionals, lists and any child order work, and a second claimant on a taken slot throws instead of rendering two of a part. A consumer `class`, `style` and `ref` survive the merge except for the geometry the rig animates. `solid-js`, `react` and `react-dom` are optional peer dependencies and each wrapper subpath is the only entry that reaches its framework, proven by packed installs that carry one framework each.

  Sixteen effects ship as their own subpath entries (`@conciv/mascot/effects/<name>`: binary, matrix, thought-cloud, pixel-bubbles, signal-rings, speech-bubble, steam, spark, spark-burst, spark-fountain, satellite, led-cone, tick-ring, signal-bars, heart, notes), so an app bundles only the one it mounts. Effects are additive and keyed: `<Mascot.Effect mount={mountSteam} />` (a stable mount — in React a new `mount` identity is an intentional effect swap) stands the default binary down, two effect children mean two live emitters, and each one enters staged out of the antenna tip and drains back into it when work stops. Travelling digits ride a `curve` (`straight`, `arc`, `hook`, `fan`, `auto`); anchored effects ignore it. The emitter is scale-relative, so the effect grows with the robot instead of staying a 9px speck on a large stage.

  Travelling digits now default to `curve: 'auto'`, resolved in one place in the binary effect, so a mascot with headroom keeps the plain vertical rise while a FAB parked near a viewport edge arcs its digits inward instead of flying them off the screen. An explicit `curve` on `<Mascot>`, `<Mascot.Binary>` or `configureBinaryEffect` still pins the path.

- [#547](https://github.com/conciv-dev/conciv/pull/547) [`4538432`](https://github.com/conciv-dev/conciv/commit/45384329144c3d7f66a41bc8296702ff6cd548f5) Thanks [@omridevk](https://github.com/omridevk)! - Pin `force3D: true` on the continuous work-loop tweens (bob, throb, blink and their pose recovery/handoff) so the browser keeps one stable compositor layer for the head, eyes and antenna instead of gsap's `force3D: 'auto'` flipping the transform representation tick to tick while concurrent tweens hit the same element.

## 0.0.19

## 0.0.18

## 0.0.17

## 0.0.16

## 0.0.15

## 0.0.14

## 0.0.13

## 0.0.12

## 0.0.11

## 0.0.10

## 0.0.9

## 0.0.8

## 0.0.7
