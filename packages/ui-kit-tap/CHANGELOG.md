# @conciv/ui-kit-tap

## 0.0.27

### Patch Changes

- Updated dependencies [[`75358fe`](https://github.com/conciv-dev/conciv/commit/75358fe88ddbc3a35ee15706574801bd578103df), [`36e9d5a`](https://github.com/conciv-dev/conciv/commit/36e9d5a093cfc35e589c63cfe164a71fa1cd698f), [`0d4ea1a`](https://github.com/conciv-dev/conciv/commit/0d4ea1ad5fda38e149e19b77d3370cf887e79c71), [`3f44510`](https://github.com/conciv-dev/conciv/commit/3f445102b9a5551df2f867a968d2f0b938d0cadf), [`2c3f0b8`](https://github.com/conciv-dev/conciv/commit/2c3f0b88d6d61fc67906e5bfe0f7ff475233d772), [`0d4ea1a`](https://github.com/conciv-dev/conciv/commit/0d4ea1ad5fda38e149e19b77d3370cf887e79c71), [`069b27c`](https://github.com/conciv-dev/conciv/commit/069b27cac3037267bb33c7725379cf7166aa8c2c), [`069b27c`](https://github.com/conciv-dev/conciv/commit/069b27cac3037267bb33c7725379cf7166aa8c2c), [`09f1a24`](https://github.com/conciv-dev/conciv/commit/09f1a24ac26fba1254d156810940ebe1c3188b4a), [`79207a0`](https://github.com/conciv-dev/conciv/commit/79207a0381c41b308e927a87f3df3c55a80ab7c0)]:
  - @conciv/ui-kit-system@0.0.27

## 0.0.26

### Patch Changes

- [#1610](https://github.com/conciv-dev/conciv/pull/1610) [`6014ff9`](https://github.com/conciv-dev/conciv/commit/6014ff9bca1f3b2689a83a91b86ca47f36faeb3a) Thanks [@omridevk](https://github.com/omridevk)! - A rich text field placed in the page after it mounts gets its editor as soon as the page holds it, hidden subtree included, and lets go of the document when it unmounts

- [#1317](https://github.com/conciv-dev/conciv/pull/1317) [`c365881`](https://github.com/conciv-dev/conciv/commit/c3658815bab141b76f6928c6263793946231bdaa) Thanks [@omridevk](https://github.com/omridevk)! - The composer's context gains `submit()`, which sends the draft as the form does and resolves when the send is done; it
  rejects with `SEND_FAILED` when the attachment upload or the send fails. The rich text editor reports a submit's
  pending and failure, so an agent submit waits for the send and fails its step when the send fails.

- [#1274](https://github.com/conciv-dev/conciv/pull/1274) [`9226985`](https://github.com/conciv-dev/conciv/commit/922698588405283f988262f485caa9a45d69b757) Thanks [@omridevk](https://github.com/omridevk)! - Focusing the composer no longer takes focus back one animation frame later. TipTap's `focus` command also calls `view.focus()` on the next frame, so a click or Tab right after the panel opened (for example on the panel or a resize handle) lost its focus to the composer.

- [#1249](https://github.com/conciv-dev/conciv/pull/1249) [`a309177`](https://github.com/conciv-dev/conciv/commit/a3091775af2f9b58660b51ae0baaa4cfdd8f66e0) Thanks [@omridevk](https://github.com/omridevk)! - Every package declares `sideEffects`: `false`, or the narrowest list of files that run something at load (CSS, worker and CLI entries, the Next.js widget start, the mascot's GSAP plugin registration, the page plugin's hot-update listener, the engine's module digest probe), so bundlers drop the modules a host does not use. Error catalogs and pure factories carry `@__PURE__` / `@__NO_SIDE_EFFECTS__` annotations.

- [#1317](https://github.com/conciv-dev/conciv/pull/1317) [`c365881`](https://github.com/conciv-dev/conciv/commit/c3658815bab141b76f6928c6263793946231bdaa) Thanks [@omridevk](https://github.com/omridevk)! - The widget agent's fixes from review: a widget call ends when its tab goes or another session takes it, agent edits
  reach a controlled field's onInput, act arguments are checked per component, a press settles on its button's pending
  and error and carries the agent source, the history leaves out controls kept from agents, an agent submit the composer
  cannot send fails, the session picker searches and opens on an agent's step, "Sent by the agent" is per send and covers
  the starters, `conciv tools` calls are another agent's, and an icon button with a tooltip keeps the caller's type.

- [#1317](https://github.com/conciv-dev/conciv/pull/1317) [`c365881`](https://github.com/conciv-dev/conciv/commit/c3658815bab141b76f6928c6263793946231bdaa) Thanks [@omridevk](https://github.com/omridevk)! - The widget's own components join an agent layer ported from ui-sdk: every kit component registers itself, and agents
  read and change the widget through the engine's `agent_snapshot`, `agent_act`, `agent_query` and `agent_history`
  tools. Steps marked `data-agent-confirm` ask the person on the approval card, and a person's changes reach the chat
  agent's next turn.

  The agent sees ui-sdk's component and action names, with `PasswordInput`, `CheckboxGroup` and `TextArea` as ui-sdk's
  components. Change details carry `canceled` and `event`, and commit callbacks get `{reason, source, event?}`. A throw
  from an app's change callback fails the agent's step. A message the agent submits through the composer shows "Sent by
  the agent" on its prompt row, and Stop marks the calls it ended as cancelled in the trace.

- Updated dependencies [[`eae6948`](https://github.com/conciv-dev/conciv/commit/eae694802bdf8e2df5d7578e225b70f43780c314), [`aaac015`](https://github.com/conciv-dev/conciv/commit/aaac01507c53fd7fc37d6fde8f430c21526bef23), [`227439c`](https://github.com/conciv-dev/conciv/commit/227439c1f947336eefd9ef401d34e9cb4fd22259), [`866c472`](https://github.com/conciv-dev/conciv/commit/866c472d655611ea0c66335a88011811ba60f94b), [`b6b8632`](https://github.com/conciv-dev/conciv/commit/b6b86321323217f9d53aa6b24eb30f452f2f36fd), [`91fd42e`](https://github.com/conciv-dev/conciv/commit/91fd42e96bb2c5e39a7313d8bf7a87189c3e0ccf), [`2ba1593`](https://github.com/conciv-dev/conciv/commit/2ba15932093d3488ca94c28be861298ea1c83ab3), [`c365881`](https://github.com/conciv-dev/conciv/commit/c3658815bab141b76f6928c6263793946231bdaa), [`838ccc1`](https://github.com/conciv-dev/conciv/commit/838ccc1956c831e3a499ddefa3fe497cc07459b4), [`a96fe4c`](https://github.com/conciv-dev/conciv/commit/a96fe4c305894c830a9c457f6e8392b4f1bea9d6), [`a96fe4c`](https://github.com/conciv-dev/conciv/commit/a96fe4c305894c830a9c457f6e8392b4f1bea9d6), [`96411e7`](https://github.com/conciv-dev/conciv/commit/96411e778168b573d5e575fc27d4bce657ddb766), [`1ccf0da`](https://github.com/conciv-dev/conciv/commit/1ccf0da37a7bdbda88a9720e6084224558d6cf16), [`a461d6e`](https://github.com/conciv-dev/conciv/commit/a461d6e7a178a896d4ac4aa6ba2cdc2b4952d603), [`77c92df`](https://github.com/conciv-dev/conciv/commit/77c92df3fb51b611573633eef0108268c79ec7b7), [`d23fe22`](https://github.com/conciv-dev/conciv/commit/d23fe221b24c1954bacfb991fe4d15736212411a), [`2405cd4`](https://github.com/conciv-dev/conciv/commit/2405cd42f6311a54071c314496f3ba8d7ae95f59), [`a96fe4c`](https://github.com/conciv-dev/conciv/commit/a96fe4c305894c830a9c457f6e8392b4f1bea9d6), [`0ab97e3`](https://github.com/conciv-dev/conciv/commit/0ab97e3f7db952f4163d2d9869ff0d45adad0881), [`7aa529f`](https://github.com/conciv-dev/conciv/commit/7aa529fd5f8d89e66a9cd0dcc7300317b97f6e8d), [`bbbc0aa`](https://github.com/conciv-dev/conciv/commit/bbbc0aa01015f28bc4d251215465b639c95f63c2), [`46aad61`](https://github.com/conciv-dev/conciv/commit/46aad619cac246916bb455d1320804ad4615572f), [`f7f722b`](https://github.com/conciv-dev/conciv/commit/f7f722b264979cadd09d739907f2d8a2c37a417d), [`0a7cf3b`](https://github.com/conciv-dev/conciv/commit/0a7cf3bd9290909f02ed994a4f3540a66ab09dcb), [`1ce19f1`](https://github.com/conciv-dev/conciv/commit/1ce19f17450df5bcb1a8f689f0e0faab56a7f44b), [`59ea0c2`](https://github.com/conciv-dev/conciv/commit/59ea0c2481ff01aefcc1b566839374852bae7c97), [`89f85b7`](https://github.com/conciv-dev/conciv/commit/89f85b7d65162b320b25833e16e05cd8554332bd), [`d456789`](https://github.com/conciv-dev/conciv/commit/d456789c0a4f33385120cb1d5d67a71f8f8d8238), [`091978f`](https://github.com/conciv-dev/conciv/commit/091978f5110f1f032131aea4d846acebd352c6db), [`c68010b`](https://github.com/conciv-dev/conciv/commit/c68010bfbd01c891359a0bb7463eb5326f4a90b2), [`a82efd5`](https://github.com/conciv-dev/conciv/commit/a82efd58d15b56240fb838a871bb8df4704c3c12), [`3e964a9`](https://github.com/conciv-dev/conciv/commit/3e964a9813785792d7bf006660c841d4c79d6fa0), [`1030ed4`](https://github.com/conciv-dev/conciv/commit/1030ed45536bde229d4bb86307d526a5a7cc7a2e), [`a309177`](https://github.com/conciv-dev/conciv/commit/a3091775af2f9b58660b51ae0baaa4cfdd8f66e0), [`9b6e7ef`](https://github.com/conciv-dev/conciv/commit/9b6e7efa8fd43b2b284b9722d566800e5345acf5), [`8bf27bf`](https://github.com/conciv-dev/conciv/commit/8bf27bf152459e0381a526be3d0c5316d9240e50), [`4d0b511`](https://github.com/conciv-dev/conciv/commit/4d0b51195e8a27d5dcbe09f12d8ea51c4f038d9d), [`55e381a`](https://github.com/conciv-dev/conciv/commit/55e381aef68c94e1509f2d7114e8609b472ed9d6), [`365a8ae`](https://github.com/conciv-dev/conciv/commit/365a8aee102750c6a446d5bb4b3731064c2f2988), [`8e83a4d`](https://github.com/conciv-dev/conciv/commit/8e83a4db884df9b7a522db926d9fbe0ef26bff01), [`dbb6f80`](https://github.com/conciv-dev/conciv/commit/dbb6f801cc8e3ce631d51a63d47ebfc95fa136b3), [`ce7f05a`](https://github.com/conciv-dev/conciv/commit/ce7f05a18462cad81e1f76c8c0fe9afbde1022c5), [`e7df27a`](https://github.com/conciv-dev/conciv/commit/e7df27acce96427e5e897659af5da1af4c0b535a), [`79bb931`](https://github.com/conciv-dev/conciv/commit/79bb9312f96024d699efa6af3a8b9876134dea2d), [`b7c1d4f`](https://github.com/conciv-dev/conciv/commit/b7c1d4f1e2f7496a1f5abd615d1d3ca6651dc678), [`4d0b511`](https://github.com/conciv-dev/conciv/commit/4d0b51195e8a27d5dcbe09f12d8ea51c4f038d9d), [`c365881`](https://github.com/conciv-dev/conciv/commit/c3658815bab141b76f6928c6263793946231bdaa), [`c365881`](https://github.com/conciv-dev/conciv/commit/c3658815bab141b76f6928c6263793946231bdaa), [`4580612`](https://github.com/conciv-dev/conciv/commit/458061261a87aea92621fff71b01dbfd1b0e994e), [`7f2513a`](https://github.com/conciv-dev/conciv/commit/7f2513afc16022659029c7aa4d257ae060ce6a7a), [`2efd173`](https://github.com/conciv-dev/conciv/commit/2efd1737ef376d22dce84104af1f23f43fa1e5c1)]:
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
- Updated dependencies [[`74d3b55`](https://github.com/conciv-dev/conciv/commit/74d3b550f749a7beb5fade7d735d7a41caf8ad41), [`1e1c3e5`](https://github.com/conciv-dev/conciv/commit/1e1c3e51d7e1adeb709b54136f5d3e3e2f8d3243), [`1237734`](https://github.com/conciv-dev/conciv/commit/1237734bce516783f7dbc4f40e6ef2c8fba4765d)]:
  - @conciv/ui-kit-system@0.0.25

## 0.0.24

### Patch Changes

- Updated dependencies []:
  - @conciv/ui-kit-system@0.0.24

## 0.0.23

### Patch Changes

- [#999](https://github.com/conciv-dev/conciv/pull/999) [`5724db1`](https://github.com/conciv-dev/conciv/commit/5724db197a3f71c050123dd34a82416031a1ecbb) Thanks [@omridevk](https://github.com/omridevk)! - A style change in a plugin or kit that the widget's stylesheet reads now rebuilds that stylesheet, instead of the build reusing an older copy that lacked the new styles.

- [#868](https://github.com/conciv-dev/conciv/pull/868) [`fad5a3c`](https://github.com/conciv-dev/conciv/commit/fad5a3cf2f02e10db265c7bf5cebdef0ef97f6af) Thanks [@omridevk](https://github.com/omridevk)! - Names ending in "Of" are gone from conciv code: every function, type and member is named with a verb first that says what it does, and the `conciv/no-of-suffix` lint rule keeps it that way. Renamed public exports: `@conciv/types/chat-event-types` `approvalAskOf` is now `readApprovalAsk` and `approvalSettledOf` is now `readApprovalSettled`; `@conciv/extension` `ConfigOf` is now `InferConfig` and `SettingsOf` is now `InferSettings`; `@conciv/db` `modelOf` is now `readModel`; `@conciv/ui-kit-chat` `parentToolCallIdOf` is now `readParentToolCallId`, and `rowMarkOf` (`@conciv/ui-kit-chat/tools`) is now `resolveRowMark`; `@conciv/ui-kit-chat-tools` `patchTextOf` is now `readPatchText`. Renamed public members: `@conciv/ai/client` `ChatSession.harnessOf` is now `readHarness`, and the `@conciv/ai/server` `drizzleChatStores` option `harnessOf` is now `readHarness`; `@conciv/mascot-react` `MascotContextValue.claimOf` is now `readClaim`; `@conciv/ui-kit-system` `VirtualListProps` `sizeOf` and `keyOf` are now `readSize` and `readKey`.

- [#1112](https://github.com/conciv-dev/conciv/pull/1112) [`f9a91b4`](https://github.com/conciv-dev/conciv/commit/f9a91b4fb3565fdf2b3ef46833c4c7d3f36b826c) Thanks [@omridevk](https://github.com/omridevk)! - Typing `@` in the composer also lists up to five other sessions, after the skills and agents, as opencode's composer does: this project's sessions on a bare `@`, other projects' once a title word is typed. A session row shows its title with a session icon, and picking one inserts `@<title>`. A `ui-kit-tap` trigger item takes an optional `insert`, the text its picked chip shows and lowers to.

- [#1112](https://github.com/conciv-dev/conciv/pull/1112) [`f9a91b4`](https://github.com/conciv-dev/conciv/commit/f9a91b4fb3565fdf2b3ef46833c4c7d3f36b826c) Thanks [@omridevk](https://github.com/omridevk)! - Typing `@` in the composer lists the engine's skills, then its agents that are neither primary nor hidden, then the session's tools from `meta.tools`, in one list named `Context` for screen readers. The engine answers skills and agents through the new `skill.list` and `agent.list` calls. Each row draws a lucide icon named for its kind (`Skill`, `Agent`) through the new optional `icon` field on a trigger item. The list keeps inside its pane: `AnchoredListbox.Root` takes an optional `boundary` element for its placement, and `RichTextField` passes its `menuBoundary` through, so a list opened near a pane's edge no longer covers the pane beside it.

- [#1136](https://github.com/conciv-dev/conciv/pull/1136) [`6664a1e`](https://github.com/conciv-dev/conciv/commit/6664a1e59b7e11930cd783b8c77e777a9f56b811) Thanks [@omridevk](https://github.com/omridevk)! - Closing the composer's model menu (a pick, Escape or a click outside it) gives the composer its focus back at once, instead of leaving it on the page for two frames. The rich text field's `focus()` now focuses the editor at once.
- Updated dependencies [[`6664a1e`](https://github.com/conciv-dev/conciv/commit/6664a1e59b7e11930cd783b8c77e777a9f56b811), [`84ea7e3`](https://github.com/conciv-dev/conciv/commit/84ea7e3fe676a4c875535e2f20ca3bc6ffa84c93), [`f9a91b4`](https://github.com/conciv-dev/conciv/commit/f9a91b4fb3565fdf2b3ef46833c4c7d3f36b826c), [`6664a1e`](https://github.com/conciv-dev/conciv/commit/6664a1e59b7e11930cd783b8c77e777a9f56b811), [`6664a1e`](https://github.com/conciv-dev/conciv/commit/6664a1e59b7e11930cd783b8c77e777a9f56b811), [`6664a1e`](https://github.com/conciv-dev/conciv/commit/6664a1e59b7e11930cd783b8c77e777a9f56b811), [`6664a1e`](https://github.com/conciv-dev/conciv/commit/6664a1e59b7e11930cd783b8c77e777a9f56b811), [`3c4c575`](https://github.com/conciv-dev/conciv/commit/3c4c575d23931e2c3714b38fa853d2b9942ddade), [`6664a1e`](https://github.com/conciv-dev/conciv/commit/6664a1e59b7e11930cd783b8c77e777a9f56b811), [`35347d2`](https://github.com/conciv-dev/conciv/commit/35347d2abd0aeb696eaa04e8df49ca7bc1d44fa9), [`bf9bac4`](https://github.com/conciv-dev/conciv/commit/bf9bac4966a6425d51a0367af435906cad9d857f), [`bf9bac4`](https://github.com/conciv-dev/conciv/commit/bf9bac4966a6425d51a0367af435906cad9d857f), [`bf9bac4`](https://github.com/conciv-dev/conciv/commit/bf9bac4966a6425d51a0367af435906cad9d857f), [`e7ddc30`](https://github.com/conciv-dev/conciv/commit/e7ddc30247704fa779205cbb8aef14505213b981), [`bf9bac4`](https://github.com/conciv-dev/conciv/commit/bf9bac4966a6425d51a0367af435906cad9d857f), [`f2d65ca`](https://github.com/conciv-dev/conciv/commit/f2d65ca836ddf7ff5cdd79bcd56a4f7aab86bb00), [`bf9bac4`](https://github.com/conciv-dev/conciv/commit/bf9bac4966a6425d51a0367af435906cad9d857f), [`e67cfba`](https://github.com/conciv-dev/conciv/commit/e67cfba64e8f66b708b16d3e5c1fd031f4984511), [`fad5a3c`](https://github.com/conciv-dev/conciv/commit/fad5a3cf2f02e10db265c7bf5cebdef0ef97f6af), [`8690874`](https://github.com/conciv-dev/conciv/commit/869087424d55eb15e5b623314569e7ecefbf6b5a), [`0bc80ef`](https://github.com/conciv-dev/conciv/commit/0bc80ef1b0ded255ab9e66a84baf6b5724f2d59f), [`6664a1e`](https://github.com/conciv-dev/conciv/commit/6664a1e59b7e11930cd783b8c77e777a9f56b811), [`0040247`](https://github.com/conciv-dev/conciv/commit/00402478d56e462a750212086ddf5202f7e51316), [`571d456`](https://github.com/conciv-dev/conciv/commit/571d456cd232387f11dd2e119d1971f409a825c6), [`3904487`](https://github.com/conciv-dev/conciv/commit/390448709c8d3ed47aa2a82772c76e7ede6e70c5), [`6664a1e`](https://github.com/conciv-dev/conciv/commit/6664a1e59b7e11930cd783b8c77e777a9f56b811), [`83c6c31`](https://github.com/conciv-dev/conciv/commit/83c6c31813526758e86b21984b7d224738920fe7), [`48a2c25`](https://github.com/conciv-dev/conciv/commit/48a2c25d52a8e400f60411ae059c92187337954a), [`f9a91b4`](https://github.com/conciv-dev/conciv/commit/f9a91b4fb3565fdf2b3ef46833c4c7d3f36b826c), [`bf9bac4`](https://github.com/conciv-dev/conciv/commit/bf9bac4966a6425d51a0367af435906cad9d857f), [`6664a1e`](https://github.com/conciv-dev/conciv/commit/6664a1e59b7e11930cd783b8c77e777a9f56b811)]:
  - @conciv/ui-kit-system@0.0.23

## 0.0.22

### Patch Changes

- [#717](https://github.com/conciv-dev/conciv/pull/717) [`63ef72e`](https://github.com/conciv-dev/conciv/commit/63ef72e40f848f3904d431c6c4556d541c950770) Thanks [@omridevk](https://github.com/omridevk)! - Backspace with the caret at the start of the composer removes the last staged attachment.

- [#720](https://github.com/conciv-dev/conciv/pull/720) [`ce77ec7`](https://github.com/conciv-dev/conciv/commit/ce77ec7c930c38c256c3d34261a4d0d83be4e585) Thanks [@omridevk](https://github.com/omridevk)! - The chat composer renders at once instead of waiting for the saved draft; a draft that arrives later fills an untouched composer and merges its attachments into one the user already typed in. The session list no longer refetches on every window focus or whenever another view of it mounts.
- Updated dependencies [[`8316848`](https://github.com/conciv-dev/conciv/commit/831684812362cd61d0c32ad5a1dd7523740e3a4e), [`68087cd`](https://github.com/conciv-dev/conciv/commit/68087cdb0a6ed0e42e454315dba7b6c99f2e7127), [`f0daa1a`](https://github.com/conciv-dev/conciv/commit/f0daa1a089aa580314962870470eda2a01c396e4), [`123466d`](https://github.com/conciv-dev/conciv/commit/123466d3313ba51a75b8828950c2c96045238abf), [`da45a1a`](https://github.com/conciv-dev/conciv/commit/da45a1a1f2e660be14090c8c8234cfc3a0479a3e), [`b96e75c`](https://github.com/conciv-dev/conciv/commit/b96e75cb63d8fab22327016f70976629ef549763), [`6d53b93`](https://github.com/conciv-dev/conciv/commit/6d53b9329faa79d6a9f7f9fec93d0241f07e9c50), [`57aa7f3`](https://github.com/conciv-dev/conciv/commit/57aa7f37cbb18fe3be0a2b6dc341fd612bdbd62c), [`059da2b`](https://github.com/conciv-dev/conciv/commit/059da2b4f46cccc818223903bbab21f3bd9c99b3), [`2721b7c`](https://github.com/conciv-dev/conciv/commit/2721b7cb943e4bfdedc5ae12024d2ed0f6c60ca2), [`913bf6e`](https://github.com/conciv-dev/conciv/commit/913bf6e383d82ac9b96df4e723909bde74a5a41c), [`8a67d39`](https://github.com/conciv-dev/conciv/commit/8a67d39d925d61aaf881a878bdd3c4dfea0193c4), [`b2dfd2b`](https://github.com/conciv-dev/conciv/commit/b2dfd2b279d7ad6bab81c3c99d3c24874de5c257), [`68087cd`](https://github.com/conciv-dev/conciv/commit/68087cdb0a6ed0e42e454315dba7b6c99f2e7127), [`68087cd`](https://github.com/conciv-dev/conciv/commit/68087cdb0a6ed0e42e454315dba7b6c99f2e7127)]:
  - @conciv/ui-kit-system@0.0.22

## 0.0.21

### Patch Changes

- Updated dependencies [[`ad66158`](https://github.com/conciv-dev/conciv/commit/ad66158ab8919dd5a482f30cca45367df5a9566b), [`71a7483`](https://github.com/conciv-dev/conciv/commit/71a74838dd923c10f8559054495a770f9f8cc0c8), [`0208423`](https://github.com/conciv-dev/conciv/commit/02084232ad633479dcbb7d6949700a31df1173ee), [`19bd8e7`](https://github.com/conciv-dev/conciv/commit/19bd8e7423d375af888579a5bffff335a3e4c7a3), [`f31c74a`](https://github.com/conciv-dev/conciv/commit/f31c74ad91e9ed4ee2def6b062a6f616dbef6ec1)]:
  - @conciv/ui-kit-system@0.0.21

## 0.0.20

### Patch Changes

- [#597](https://github.com/conciv-dev/conciv/pull/597) [`d07737b`](https://github.com/conciv-dev/conciv/commit/d07737b093afd7e373ca7abd7c918cc572bd83d6) Thanks [@omridevk](https://github.com/omridevk)! - An external write to a rich text field no longer throws the caret to the end. The controlled value now
  arrives as a ProseMirror transaction that replaces only the differing span, so the editor's own position
  mapping carries the selection through it; a restore into an empty field still lands the caret at the end,
  a write that spans a trigger chip still flattens it to plain text, and the write still resets the undo
  history, so one undo after a restore cannot empty the field.
- Updated dependencies [[`d07737b`](https://github.com/conciv-dev/conciv/commit/d07737b093afd7e373ca7abd7c918cc572bd83d6), [`9549d4a`](https://github.com/conciv-dev/conciv/commit/9549d4a6b484da8e40135eb8abd676ade23ba1b2), [`e1a0c8b`](https://github.com/conciv-dev/conciv/commit/e1a0c8b982297279cc8ac4cab0c2d8d26a139dd1), [`6699828`](https://github.com/conciv-dev/conciv/commit/669982843b265d397771ca9bfd607aa5976a8ff3), [`478c83b`](https://github.com/conciv-dev/conciv/commit/478c83bdee4d5d7c5e7a27c3586d030907ccf80c), [`d07737b`](https://github.com/conciv-dev/conciv/commit/d07737b093afd7e373ca7abd7c918cc572bd83d6), [`d07737b`](https://github.com/conciv-dev/conciv/commit/d07737b093afd7e373ca7abd7c918cc572bd83d6)]:
  - @conciv/ui-kit-system@0.0.20

## 0.0.19

### Patch Changes

- Updated dependencies [[`6ce79cf`](https://github.com/conciv-dev/conciv/commit/6ce79cf66cb0629ba965af4d4d06b242c673b017)]:
  - @conciv/ui-kit-system@0.0.19

## 0.0.18

### Patch Changes

- Updated dependencies []:
  - @conciv/ui-kit-system@0.0.18

## 0.0.17

### Patch Changes

- Updated dependencies []:
  - @conciv/ui-kit-system@0.0.17

## 0.0.16

### Patch Changes

- Updated dependencies []:
  - @conciv/ui-kit-system@0.0.16

## 0.0.15

### Patch Changes

- Updated dependencies []:
  - @conciv/ui-kit-system@0.0.15

## 0.0.14

### Patch Changes

- Updated dependencies []:
  - @conciv/ui-kit-system@0.0.14

## 0.0.13

### Patch Changes

- Updated dependencies []:
  - @conciv/ui-kit-system@0.0.13

## 0.0.12

### Patch Changes

- Updated dependencies []:
  - @conciv/ui-kit-system@0.0.12

## 0.0.11

### Patch Changes

- Updated dependencies []:
  - @conciv/ui-kit-system@0.0.11

## 0.0.10

### Patch Changes

- Updated dependencies []:
  - @conciv/ui-kit-system@0.0.10

## 0.0.9

### Patch Changes

- Updated dependencies []:
  - @conciv/ui-kit-system@0.0.9

## 0.0.8

### Patch Changes

- Updated dependencies []:
  - @conciv/ui-kit-system@0.0.8

## 0.0.7

### Patch Changes

- Updated dependencies []:
  - @conciv/ui-kit-system@0.0.7

## 0.0.6

### Patch Changes

- Updated dependencies []:
  - @conciv/ui-kit-system@0.0.6

## 0.0.5

### Patch Changes

- [`8cb9336`](https://github.com/conciv-dev/conciv/commit/8cb9336039f829d66166a2bb0635d97b84454139) Thanks [@omridevk](https://github.com/omridevk)! - new version with fixed deps

- Updated dependencies [[`8cb9336`](https://github.com/conciv-dev/conciv/commit/8cb9336039f829d66166a2bb0635d97b84454139)]:
  - @conciv/ui-kit-system@0.0.5

## 0.0.4

### Patch Changes

- Updated dependencies []:
  - @conciv/ui-kit-system@0.0.4

## 0.0.3

### Patch Changes

- Updated dependencies []:
  - @conciv/ui-kit-system@0.0.3

## 0.0.2

### Patch Changes

- Updated dependencies []:
  - @conciv/ui-kit-system@0.0.2

## 0.0.1

### Patch Changes

- Updated dependencies []:
  - @conciv/ui-kit-system@0.0.1
