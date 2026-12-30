---
'@conciv/backend-defaults': patch
---

A chat turn now says what the model did. Every turn runs through TanStack AI's `chat()` pipeline, and the engine
collected almost none of what that pipeline reports: a successful turn stored no row at all, token counts and cost
never reached a log event, tool timing was measured and thrown away, and raising the engine's log level changed
nothing for the AI pipeline. The new `conciv-ai-event` middleware accumulates the turn in its closure and writes one
`[ai] a chat turn ran` line at whichever terminal hook runs, onto the open `chat.turn` unit: the model and provider,
the number of model calls and agent-loop steps, the retries, the input, output, cache and reasoning tokens, the
provider's cost and context window, the per-step usage, the finish reason and duration, each tool call with its
duration and outcome, and, for a turn that ended early, the abort reason and whether a cancel was asked for. The
field names are evlog's own `AIEventData`, so an evlog drain and its `analyze-logs` skill read these rows as they
read their own. A field whose source reported nothing is left out rather than written as a zero. No prompt, no
completion and no tool input is captured, behind no option: the transcript already holds the turn's text. The line
also gives the turn's event something to say, so a successful run is a row instead of being discarded.

The debug categories the engine hands `chat()` follow its effective log level instead of being off for good:
`request`, `tools`, `agentLoop` and `config` turn on at `debug`, `provider` and `output` join them at `trace`, and
the SDK's own `debug` and `info` messages are stored as lines the way its warnings and errors already were.

A sandbox that cannot start says so. The `sandbox.status` activity row is still dropped before it reaches the stream
or the store, but a `failed` status is logged first, with the run, the thread, the provider and the sandbox's own
error, so a boot failure is no longer silent.

The engine also exports metrics now. `otelMiddleware` was already recording `gen_ai.*` spans wherever a tracer is
configured, but it was called without a meter, so the two GenAI histograms it can record —
`gen_ai.client.operation.duration` and `gen_ai.client.token.usage` — were dropped. The engine's OTLP setup gained a
metrics pipeline beside its tracing one: with `OTEL_EXPORTER_OTLP_ENDPOINT` set it builds a `MeterProvider` whose
periodic reader exports to `${endpoint}/v1/metrics` every 60 s, carrying the same resource attributes as the
traces, and shuts the reader down with the engine. Without an endpoint nothing is built and no meter exists, as
before.
