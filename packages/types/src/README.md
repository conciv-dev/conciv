# types/src

## Overview

Zod schemas and TypeScript types for the conciv wire protocol: chat sessions and content, AG-UI custom chat events, terminal control messages, bundler config and module-graph schemas, and harness types. A few runtime helpers: path and port helpers, and a payload budget. No RPC method names are defined here.

## Interface

- One file per concern, one `package.json` subpath per file: chat (`chat-*.ts`), harness contracts (`harness-types.ts`), rpc paths and headers (`rpc-types.ts`, `RPC_WS_PATH` is `'/rpc-ws'`), the events between the widget and its host (`event-bus.ts`: connection changed, panel toggled and dock reveal, which the widget sends, each detail naming the sending widget in `widget`; `conciv:panel` with a `WidgetPanelCommand`, which the host sends on the mount element), config (`config-types.ts`), terminal control (`terminal-types.ts`), UI input and markers (`ui-types.ts`), ports (`connect-ports.ts`), the state dir's name (`state-types.ts`), the skins conciv ships (`skins.ts`), and what a user may set (`preferences.ts`).
- Wire types only, no Node logic: no module here imports `node:*`. The Node helpers that create the state dir, the browser trust file and the migration lock live in `@conciv/home` (`state-dir`, `engine-trust`, `migration-lock`).

## Invariants

- `plugin-layout.ts`: the **names** a plugin's build writes, stated once so the emitter
  (`@conciv/backend-plugin-api`'s builder) and every consumer derive them instead of restating them. Split by who
  depends on each name, because they are different consumers with different reach: `engineArtefacts` is what the
  engine resolves and loads from disk with no bundler involved (`index.js`, `rpc.js`, `plugin-experimental.cjs`), and
  `bundlerArtefacts` is what the user's bundler reads through `@conciv/unplugin` (`page-half.js`, the sibling
  `page-half-shared.js` it imports, `page-half.inline.js` for Next's pasted path, and `bundler-hooks.js`, which runs
  in Node inside the bundler). A half's specifier for its sibling comes from `bundlerSpecifier`, never spelled a
  second time.
- The **directory** is two different facts and this module states only the second. Where a build writes is the host
  build's own output directory (tsdown's, which the builder reads as `path.dirname(outFile)`); the halves are emitted
  with `context.emitFile`, so they land wherever that build writes and nothing here can move them. `publishedOutDir`
  is the directory a _published_ plugin keeps its output in, which is what `Host.resolve` and the unplugin look under
  when they read an installed package. Changing `publishedOutDir` alone moves the lookups, not the emission - that
  asymmetry is measured, not assumed, and it is why the constant says `published`.

- `PREFERENCES` (`preferences.ts`): the table of every key a user may set, composed from one file per area under `preferences/` (`appearance.ts` colour scheme and skin, `chat.ts` chat width, `launcher.ts` launcher and open-on-load, `panel.ts` close-on-outside-click, `agent.ts` whether the agent may inspect conciv, `shortcuts.ts` command shortcuts, `logs.ts` log level and redaction), so a preference is declared next to what it configures and `preferences.ts` declares no key itself. Each entry holds that key's schema and its fallback together, built with `preferences/preference.ts`; `PreferenceKey`, `PreferenceValue<Key>` (the key's resolved type, which is its fallback's type), `Preferences` (what one layer holds, every key optional), `isPreferenceKey` and `PreferenceKeySchema` all derive from it, and each entry carries the optional, catching schema one layer is decoded with. `foldCommandShortcuts(layers)` is the shortcuts area's own fold, since a record key merges per command from the lowest layer up instead of taking the top layer whole, while `latest` stays last-wins for scalars. `decodePreferences(stored)` walks the table and decodes one raw record into a layer, so a key lives in one place only: a key the layer does not set, or sets to a value the schema refuses, reads as unset, so the layer below answers. `@conciv/client`'s `latest` is the one reader over the decoded layers, which their own source hands over ordered, lowest priority first, for the engine and the widget alike; `effectiveLogs` (`config-types.ts`) stays its own rule, since `CONCIV_LOG_LEVEL` and the conciv config are not user settings layers.

- `SessionId` (`chat-types.ts`): /^ses_[A-Za-z0-9_-]{1,128}$/ (validator only; ids are made by `@conciv/protocol/schema/session-id`); `HarnessSessionId` /^[A-Za-z0-9_-]{1,128}$/
- `BrowserTabId` (`chat-types.ts`): `tab_` and a UUID (8-4-4-4-12 hex), then up to 7 more `.`-joined UUIDs for a child tab, branded, made by `createBrowserTabId()` (`tab_` plus `crypto.randomUUID()`), checked by `isBrowserTabId(id)`; a call's own page is the page its socket shows, not a header, and an outside caller names the page it acts on in the call's input. A tab id is never a session id.
- `ChatContentPartSchema` (`chat-types.ts`): image and document payloads must be non-empty valid base64 within the base64 length of MAX_ATTACHMENT_RAW_BYTES
- `PermissionDecisionSchema` (`chat-types.ts`) carries the reply: `once`, `always` or `reject`
- `defineChatEvent` (`chat-event-types.ts`): create() throws on invalid input; parse() returns null on mismatch
- `isRunPhaseTerminal` (`chat-event-types.ts`): completed, failed and aborted are terminal
- `TtyClientControlSchema` (`terminal-types.ts`): cols and rows 2..500; inject text 1..4096 chars
- `aguiSnapshotFor` (`ui-types.ts`): throws unless the chunk is a MESSAGES_SNAPSHOT

## Verification

- Typecheck and lint: `cd packages/types && pnpm typecheck`, then `pnpm lint` at the repo root
