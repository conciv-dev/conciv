# AI observability: one `ai` field on the chat turn

Status: building (2026-12-30) on `fix/ai-event-middleware`. That branch ships `aiEvent`, the level-driven debug
categories, the failed-sandbox line and the metrics pipeline of point 4. Point 3 was already answered on `main`
before the branch started: `otelMiddleware` is installed whenever `config.tracer` is set (`chat-server.ts`, with
an `attributeEnricher`). Point 4 is answered by the branch: the maintainer authorized the `@opentelemetry/*`
packages for it, so the engine now builds a `MeterProvider` and `otelMiddleware` is called with a meter.

## Problem

The engine runs every agent turn through TanStack AI's `chat()` pipeline and collects almost none of what that
pipeline reports. A healthy turn leaves no trace at all.

1. A successful turn stores nothing. The `chat.turn` unit carries `sessionId`, `runId` and `kind`
   (`packages/backend-defaults/src/ai/delivery.ts:124`) and no line at or above `info`, so
   `discardUnitWithNothingToSay` drops the whole event (`packages/log/src/server/log-settings.ts:89`). There is no
   row for a run that worked, so no latency, no model, no token count, ever.
2. Every SDK debug category is hardcoded off and the `debug` and `info` methods of the logger we hand it are
   no-ops (`packages/backend-defaults/src/ai/chat-server.ts:602-640`). Raising the engine's level to `debug` or
   `trace` changes nothing for the AI pipeline: no provider frames, no chunks, no tool steps, no agent-loop
   phases, no outgoing request lines.
3. ~~`otelMiddleware` is never installed.~~ **Wrong — it already is.** `chat-server.ts:1001` on `main` reads
   `tracer === undefined ? [] : [otelMiddleware({tracer, attributeEnricher: chatAttributes})]`, imported at line
   30, with `chatAttributes` (line 415) adding `conciv.session.id`, `conciv.run.id` and `conciv.harness.id` to
   every span. So the chat root span, the per-iteration span, the per-tool span and the whole `gen_ai.*`
   attribute set are already there whenever a tracer is configured. This item came from a `grep` cut short by
   `head -40`; the only true part of it is item 4 below.
4. ~~There is no `Meter`.~~ **Answered by this branch.** It was true: `packages/log/src/server/otlp.ts` built a
   tracing layer and an evlog OTLP log drain and nothing for metrics, so `gen_ai.client.operation.duration` and
   `gen_ai.client.token.usage` could not be recorded even with the middleware in place. `otlp.ts` now also exports
   `metricsLayer`, which builds a `MeterProvider` (`@opentelemetry/sdk-metrics`) over a
   `PeriodicExportingMetricReader` wrapping an `OTLPMetricExporter`
   (`@opentelemetry/exporter-metrics-otlp-http`) pointed at `${endpoint}/v1/metrics`, with the same resource the
   tracer gets, and provides the meter as the `OtelMeter` service; `chat-server.ts` passes it to
   `otelMiddleware`. The exporter is pinned to `0.219.0`, not a later `0.222`/`0.223`: `0.219.0` is what our trace
   exporter already resolves, so both signals share one `@opentelemetry/otlp-exporter-base@0.219.0`,
   `@opentelemetry/otlp-transformer@0.219.0` and `@opentelemetry/core`/`resources` `2.8.0` instead of splitting
   the exporter base across two copies. The export interval is the library and spec default, 60 s.
5. Token counts and cost never reach a log event. `onUsage` writes the session row only
   (`packages/backend-defaults/src/turn.ts:486-497`), although `tokenUsageToSnapshot`
   (`packages/types/src/usage-types.ts:56`) already has input, output, cache read, cache write, reasoning, cost
   and context window.
6. Tool-call timing is measured and thrown away. `toolHistory` stamps `time.start` and `time.end` per
   `toolCallId` onto message metadata (`packages/backend-defaults/src/ai/chat-server.ts:188-214`) and logs
   nothing. No per-tool name, duration or outcome.
7. No terminal information. `onAbort` is not used anywhere, and `onFinish` is used only by `compactionStamp`
   (`packages/backend-defaults/src/ai/chat-server.ts:97`), for persistence. The logs cannot tell a user cancel
   from a client disconnect from a consumer that stopped iterating, and never carry `finishReason` or the run's
   duration.
8. Sandbox lifecycle is silent. `withoutSandboxStatus` drops every `sandbox.status` row
   (`packages/backend-defaults/src/ai/chat-server.ts:112-121`), including `status: 'failed'` with its `error`, and
   `defineSandbox` declares no `onReady`, `onError` or `onDestroy`
   (`packages/backend-defaults/src/ai/chat-server.ts:641-647`). A sandbox that fails to boot leaves no line of its
   own.
9. The agent loop is opaque. `retry: {maxRetries: 2}` is set
   (`packages/backend-defaults/src/ai/chat-server.ts:1020`) with no `onModelError` hook and no iteration count, so
   a turn that burned three provider calls looks exactly like one that burned one.

## Why not `evlog/ai`

evlog ships this integration for the Vercel AI SDK: `createAILogger`, `createAIMiddleware` and
`createEvlogIntegration` on the `evlog/ai` subpath, writing one `ai` object onto the wide event
(`_ref/evlog/packages/evlog/src/ai/index.ts:893`, `log.set({ai: data})`).

We cannot call it. Its entry imports the Vercel `ai` package at module scope (`import * as aiModule from 'ai'`,
`import {gateway, wrapLanguageModel} from 'ai'`) and its hooks are typed `(event: unknown)` against AI SDK v6/v7
telemetry payloads. Reusing it would mean adding `ai` as an engine dependency to borrow an accumulator, and
hand-building payloads for an undocumented shape. There is no TanStack AI integration upstream; the nearest
precedent is `evlog/eve`, their per-framework adapter for another agent framework.

So we port the field shape, not the package. The shape is the valuable part: evlog's drains, dashboards and their
published `analyze-logs` skill already read `ai.*`.

## Solution

Two middleware, side by side on every turn's `middleware` array. They are complementary, the way evlog describes
its own pair: one writes one wide event into evlog, the other writes `gen_ai.*` spans and histograms to OTLP.

```ts
middleware: [...existing, aiEvent(config.runtime), ...(tracer === undefined ? [] : [otelMiddleware({tracer, meter})])]
```

### 1. `aiEvent`: the TanStack AI counterpart of `evlog/ai`

A middleware, not a logger object. evlog needs `createAILogger(log)` to return a handle because its product is
`wrap(model)`, typed against the Vercel `LanguageModel`, and because `captureEmbed` has no other way in. We have no
model to wrap: TanStack AI's seam is the `middleware` array, and `chat()` reports everything through hooks. So the
whole thing is one function returning one middleware, the shape this file already uses three times —
`withoutSandboxStatus()`, `agentFileEvents(runtime)`, `toolHistory()`, each built per turn with its state in the
closure (`packages/backend-defaults/src/ai/chat-server.ts:1025-1071`).

```ts
function aiEvent(runtime: EngineRuntime) {
  // the per-turn accumulator lives here, the way toolHistory keeps its Map
  return defineChatMiddleware({
    name: 'conciv-ai-event',
    onStart,
    onIteration,
    onUsage,
    onAfterToolCall,
    onModelError,
    onFinish,
    onAbort,
    onError,
  })
}
```

| evlog                                                   | conciv                                                                                                                                                                                    |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `createAILogger(log)` → handle                          | `aiEvent(runtime)` → middleware. The `EngineRuntime` is our `useLogger(event)`: `runInCurrentUnit` puts the line in the open `chat.turn` unit                                             |
| `ai.wrap(model)`                                        | nothing. The middleware array is the seam                                                                                                                                                 |
| `log.set({ai: data})`                                   | one `Log.info('[ai] a chat turn ran', {ai: data})` at the terminal hook                                                                                                                   |
| `ai.getMetadata()`                                      | skipped: the run row's `usage_json` is already written by TanStack's `withPersistence` (`ai/chat-stores.ts:50`), and per-call usage already reaches the session row through `hooks.usage` |
| `ai.captureEmbed`, `ai.getEstimatedCost`, `ai.onUpdate` | skipped. No embedding calls in the engine; harnesses report real cost, so a pricing map adds nothing; live usage already reaches the widget through `hooks.usage`                         |

The accumulator writes once, at `onFinish` / `onAbort` / `onError`, through one `Log.info`. That line does three
things: it carries the fields, it gives the unit something to say so a successful turn stops being discarded, and
it needs no new evlog plumbing — unit fields merge, so this stays one row per turn.

### 2. `otelMiddleware`

`config.tracer` is already threaded to the chat server, and the middleware ships in the `@tanstack/ai` we already
depend on. Install it whenever the tracer is not `undefined`. That alone buys the chat root span, the per-iteration
span, the per-tool span and the full `gen_ai.*` attribute set — model, response model, finish reasons, token
usage, cache and reasoning tokens, cost, tool outcome — for one line of wiring. Add a `Meter` to the OTLP layer so
`gen_ai.client.operation.duration` and `gen_ai.client.token.usage` have somewhere to land.

`captureContent` stays at its default `false`: prompts are the person's data, and `redact` is the only safe way to
flip it.

### The field set

Copied from evlog's `AIEventData` so the names match theirs, with the conciv-only additions last.

| Field                                        | Source                                                                                        |
| -------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `calls`                                      | one per `beforeModel` iteration                                                               |
| `steps`                                      | `onIteration`                                                                                 |
| `model`, `models`                            | `ctx.model` per iteration                                                                     |
| `provider`                                   | the turn's harness id (`claude-code`, `codex`, `opencode`, `acp`)                             |
| `inputTokens`, `outputTokens`, `totalTokens` | `onUsage`, summed over iterations                                                             |
| `cacheReadTokens`                            | `onUsage`, `promptTokensDetails.cachedTokens`                                                 |
| `cacheWriteTokens`                           | `onUsage`, `promptTokensDetails.cacheWriteTokens`                                             |
| `reasoningTokens`                            | `onUsage`, `completionTokensDetails.reasoningTokens`                                          |
| `costUsd`                                    | `onUsage`, `usage.cost ?? providerUsageDetails.totalCostUsd`                                  |
| `finishReason`                               | `onFinish`, `info.finishReason`                                                               |
| `totalDurationMs`                            | `onFinish`, `onAbort` or `onError`, `info.duration`                                           |
| `tools`                                      | `onAfterToolCall`, `info.{toolName, duration, ok, error}` — no need for the `toolHistory` map |
| `toolCalls`                                  | names only, from the same hook                                                                |
| `error`                                      | `onError`, `info.error`                                                                       |
| `stepsUsage`                                 | `onUsage` per iteration: `{model, inputTokens, outputTokens}`                                 |
| `contextWindow`                              | conciv: from `tokenUsageToSnapshot`                                                           |
| `abortReason`, `cancelRequested`             | conciv: `onAbort`, `info.reason` and `info.cancelRequested`                                   |
| `retries`                                    | conciv: `onModelError`                                                                        |

`prompt`, `output` and tool inputs stay out. evlog has them behind opt-in options with a `transform` for
redaction; conciv does not need prompt text in its own log store, and a turn's text is already the transcript.

### The other two changes

- **Debug categories follow the engine's level.** Replace the hardcoded `false`s and the two no-op methods in
  `silentCategories` with real `Log.debug` and `Log.info` lines, and turn on `request`, `tools`, `agentLoop` and
  `config` at `debug`, adding `provider` and `output` at `trace`. The bridge already exists; only the discarding
  goes. Each line lands inside the open `chat.turn` unit, where the level rule already drops it when the engine's
  level is higher.
- **Sandbox lifecycle lines.** Log the `sandbox.status` row before `withoutSandboxStatus` drops it, so a `failed`
  status keeps its error, and declare `onError` on the sandbox definition.

## Non-goals

- No new log row per chunk, per tool or per iteration. Everything above merges into `chat.turn`.
- No prompt or completion capture, in evlog or in OTel.
- No dependency on the Vercel `ai` package.
- No upstream contribution of an `evlog/tanstack-ai` subpath.

## Tests

- A turn through the fake engine ends with one stored `chat.turn` row whose `ai.calls`, `ai.model`,
  `ai.inputTokens`, `ai.outputTokens` and `ai.finishReason` are set, where today there is no row at all.
- A turn stopped through `ChatServer.stop` stores `ai.cancelRequested: true` and an `ai.totalDurationMs`; a turn
  whose consumer only stopped iterating stores `ai.cancelRequested: false`. `AbortInfo.cancelRequested` is `true`
  exactly when the abort reason was `RUN_CANCEL_REASON`, which is what `cancelRuns` aborts with.
- A turn whose tool fails stores that tool in `ai.tools` with `success: false` and its error.
- At engine level `info` the per-chunk lines are absent from the row; at `debug` the tool and agent-loop lines are
  inside it.
