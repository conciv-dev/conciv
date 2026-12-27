# protocol/src

## Overview

Defines the oRPC `contract` router between the engine and its clients (auth, sessions, tabs, jobs, settings, drafts,
markers, chat, registry, code, meta, skill, agent, fs, plugin, experimental, event) and the zod row schemas
those procedures use.

- `contract.ts`: the router. `event.subscribe` is an asyncIteratorObject of
  `EventEnvelopeSchema`, the engine's one event stream; its envelope is not a typed union, the precise union is the
  SDK's type.
- `rows.ts`: the session, draft and marker row schemas.
- `source-location.ts`: the one declaration of the source-location types.
- `code-reply.ts`: the one formatter from a code execution result to MCP content, used by the engine's MCP endpoint (`packages/backend-defaults/src/engine/api/mcp.ts`) and the CLI hub (`packages/cli/src/hub.ts`).
- `schema/`: the event, session, message, permission, tool, job and plugin schemas, and the
  browser tab schemas (`browser-tab.ts`, including `BrowserTabActing` (`{sessionId, client}`), one entry per session
  with an in-tab call running on a page, which `tabs.acting` streams) with their durable `tab.opened`, `tab.updated`
  and `tab.closed` events (`browser-tab-event.ts`).
- `execute-schemas.ts`: the `execute_typescript` tool's input and output schemas.
- `simulation.ts`: the drive contract (`uiContract`) the widget serves in drive mode.
- `page.ts`: the page plugin's rpc contract (`Definition`, id `experimental.page`) and every schema it reaches: the page operations table (`Operations`, each with its input, output, action, `mutating` and `capture`), `Action`, `Command`, `Result` with its base64 `File` codec, `Outcome`, `Control`, the stored grab, the element captures, the action queue results and the symbolication input. The page plugin (`@internal/plugin-page`) implements it; other plugins call it through `ctx.rpc(Definition)`.
- `widget.ts` (`./widget`): the in-page `PanelDefinition` interface (`open`, `close`, `toggle`), `WidgetApi`, which holds it, and `createPanelProxy()`: `run(command)` calls the target set with `setTarget(controls)`, else keeps it; `setTarget` runs the kept commands in order, each awaited and each failure passed to `reportError`, then clears the list; `setTarget` resolves `ready` the first time and returns the function that clears it. `WidgetPanelCommandSchema` checks a `conciv:panel` event's `detail`. Nothing leaves the page. `Engine` is the public half of the opaque engine (`{$$type: '@conciv/Engine'}`) a host passes as `ConcivInit.engine`; only `OpaqueEngine` (`@internal/frontend-app-api`) makes one.
- `schema/browser-grant.ts` (`./schema/browser-grant`): `PageUrlSchema`, the one http/https page-URL check `conciv auth link` and `conciv auth grant` both take their URL argument through, `BrowserGrantSchema` (`label`, 1 to `GRANT_LABEL_MAX_LENGTH` characters, `origin`, a `PageUrlSchema`, and `ttlMs`, how long the grant lives, `GRANT_TTL_DEFAULT_MS` when the caller names none and `GRANT_TTL_MAX_MS` at most), the input of `auth.grantBrowser`, and `browserGrantRequester({label, origin, ttlMs})`, which only renames a grant's fields to the trust row's `{browser, origin, ttlMs}` and validates nothing: it takes the plain shape, not the schema's own type, because the dock mints with the name of a dev server that may have resolved no URL. `BrowserGrantSchema` at the rpc boundary is the one check. The engine's handler and the Vite DevTools dock both mint through it, so a row reads the same whichever door granted it.
- `magic-link.ts` (`./magic-link`): `MAGIC_LINK_PARAM` (`conciv_otp`), the one name of the magic-link code, and `magicLinkUrl(pageUrl, code)`, which merges the code into the page URL's fragment and keeps its path, query and other fragment params (devframe's `buildOtpAuthUrl`). The engine's login banner and `conciv auth link` build their link with it; `consumeMagicLinkCode` (`@conciv/client/magic-link`) reads the same name. It imports nothing, so a page's early script can import it.
- `index.ts`: the `.` entry, re-exports `rows.ts`, `source-location.ts`, `contract.ts` and `code-reply.ts`.

## Invariants

- `sessions.rename` requires `title` of 1-120 characters and declares `NOT_FOUND`; `sessions.model` declares `NOT_FOUND` and `UNKNOWN_MODEL`; `chat.send` takes an optional `model` and an optional `effort` (a `ReasoningEffortSchema` value or null) and declares `DELETED`, `UNKNOWN_HARNESS`, `UNKNOWN_MODEL`, `UNSUPPORTED_EFFORT` and `APPROVAL_DENIED`; `sessions.switchHarness` takes a non-empty `harnessId` and an optional non-empty `model` and declares `NOT_FOUND`, `UNKNOWN_HARNESS`, `UNKNOWN_MODEL` and `SESSION_RUNNING`; `SessionMetaSchema` carries a nullable `effort` and `lastRunAt: number | null`, the start of the session's newest run (null until it has run) (`contract.ts`, `rows.ts`).
- `chat.send` can raise `MESSAGE_WITHDRAWN` on its open event iterator after the run was accepted for delivery. Catch it while consuming the stream. The HTTP response has already started. Run storage failures reach the stream as `RUN_ERROR` events. The unary `sessions.compact` procedure declares `RUN_WRITE_FAILED` and `RUN_LOOKUP_FAILED` for those failures.
- `chat.stop` takes optional `runIds`, each a non-empty string (none stops the session's run and cancels its code-mode jobs); `chat.permissionDecision` and `chat.uiReply` name their session in the input and declare `UNKNOWN_REQUEST` (`contract.ts`).
- `registry.invoke` requires a non-empty `name` and `input` as `record<string, unknown>`, takes an optional `agentSession` (the session of the agent whose process makes the call), and declares the `registryCallErrors` set (`contract.ts`).
- `ToolCommandSignatureSchema.errors` defaults to `[]` (`contract.ts`).
- `BrowserTabId` (`@conciv/types/chat-types`, with `createBrowserTabId` and `CONCIV_BROWSER_TAB_HEADER`) is `tab_` plus a 36-character UUID; a tab's `url` is at most 16 384 characters and its `title` at most 2 048 (`schema/browser-tab.ts`).
- `StreamChunkSchema` checks only that a chunk is a non-null object, then casts it to `ChatEvent` (`contract.ts`).
- `DraftRowSchema` requires `selectionStart` / `selectionEnd` to be integers >= 0 and maps null `attachments` to `[]`; `drafts.set` takes the whole row, `updatedAt` included, which the engine stores as sent (`rows.ts`, `contract.ts`). `MarkerRowSchema.afterMessageId` is the id of the message the marker follows, `null` before the first message (`rows.ts`).
- `logs.query` takes a `where` of at most 4096 characters (CEL, checked and run by the engine), `groupBy` of at most 3 fields, a `bucket` and `limit` 1-2000; `since` and `until` are ISO-8601 times with an offset, normalised to UTC with milliseconds; a field is a dotted identifier path of at most 128 characters; rows order by `timestamp`, `level`, `service`, `status`, `durationMs`, `path` or `message` (`ROW_ORDER`, `RowField`, `isRowField`; `LogOrder` is `{by, dir}`), groups by `count`, `bucket` or a `groupBy` key; a group is `{keys, bucket, count}`; it declares `LOGS_WHERE` and `LOGS_TOO_BROAD` (`schema/logs.ts`, `contract.ts`). `logs.attributes` takes the same `where`, `since` and `until`, an optional `key` field and `limit` 1-50, and declares the same errors.
- `code-reply.ts`: every text is capped at `RESULT_CAP_CHARS` (50000) characters to a `conciv:truncated` envelope keeping the first 4000.

## Side Effects

- None: schemas and pure formatters.

## Verification

- `pnpm typecheck` in `packages/protocol`, and `pnpm lint` at the repo root
