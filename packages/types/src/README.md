# types/src

## Overview

Zod schemas and TypeScript types for the conciv wire protocol: chat sessions and content, AG-UI custom chat events, terminal control messages, bundler config and module-graph schemas, and harness types. A few runtime helpers: path and port helpers, and a payload budget. No RPC method names are defined here.

## Interface

- One file per concern, one `package.json` subpath per file: chat (`chat-*.ts`), harness contracts (`harness-types.ts`), rpc paths and headers (`rpc-types.ts`, `RPC_WS_PATH` is `'/rpc-ws'`), engine trust (`engine-trust.ts`), the window events the widget reports to its host (`event-bus.ts`: connection changed, panel toggled, dock reveal; the widget sends them, it takes no command through them; and dev server changed, which the host's dev-server integration sends and the widget's engine connection reads, to hold its reconnects while the dev server is down), config (`config-types.ts`), terminal control (`terminal-types.ts`), UI input and markers (`ui-types.ts`), ports and the state dir (`connect-ports.ts`, `state-types.ts`), the migration lock (`migration-lock.ts`, node only: `openDatabase` and `takeMigrationLock`, the one lock `home.db` and the engine's `conciv.db` migrate under; it lives here because both openers depend on this package and it depends on no workspace package).

## Invariants

- `SessionId` (`chat-types.ts`): /^ses_[A-Za-z0-9_-]{1,128}$/ (validator only; ids are made by `@conciv/protocol/schema/session-id`); `HarnessSessionId` /^[A-Za-z0-9_-]{1,128}$/
- `ChatContentPartSchema` (`chat-types.ts`): image and document payloads must be non-empty valid base64 within the base64 length of MAX_ATTACHMENT_RAW_BYTES
- `PermissionDecisionSchema` (`chat-types.ts`) carries the reply: `once`, `always` or `reject`
- `defineChatEvent` (`chat-event-types.ts`): create() throws on invalid input; parse() returns null on mismatch
- `isRunPhaseTerminal` (`chat-event-types.ts`): completed, failed and aborted are terminal
- `TtyClientControlSchema` (`terminal-types.ts`): cols and rows 2..500; inject text 1..4096 chars
- `aguiSnapshotFor` (`ui-types.ts`): throws unless the chunk is a MESSAGES_SNAPSHOT

## Verification

- Typecheck and lint: `cd packages/types && pnpm typecheck`, then `pnpm lint` at the repo root
