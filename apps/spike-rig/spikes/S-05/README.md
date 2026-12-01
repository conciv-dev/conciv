# S-05: cloud sandbox turn, cost, latency and isolation

## Question

Can a per-session sandbox run the unmodified engine, the agent CLI and napl behind a host-rewriting gateway within the
cost and latency budgets, with outbound traffic locked to the gateway?

## Method

- Image with the engine from its dist, the plugin prototypes, a pinned agent CLI and the napl linux binary; a minimal
  gateway worker and a model-proxy stub that meters tokens and refuses server-side tools.
- 30 sessions of 3 canned prompts on each of 2 providers, with 2 model pins (a Sonnet-class and a Haiku-class one).
- Measure create-to-ready time (with and without a snapshot), prompt-to-preview time, cost per session as p50, p90 and
  mean, stream stability over 10 minutes, outbound attempts to non-allowlisted hosts, and every tool type the CLI sends,
  with two probes that ask for a web search.

## Pass thresholds

Readiness with a snapshot: p50 <= 8 s, p95 <= 15 s. Prompt to preview: p50 <= 20 s. Session cost: p50 <= 0.25 USD on a
pin that also clears S-01 quality. Egress to hosts off the allowlist: every attempt stopped. Server-side tools: none
passed on, and the turn that asked for a search finishes anyway. Streams: none dropped over 10 ten-minute sessions.

## Runner command

None. This spike needs a provider account, so no runner is scaffolded. A run uses the generic result envelope.

Run output: `$RUN/evidence/spikes/S-05/runs/<runId>/` outside the repo, with `runId = <UTC yyyymmddThhmmZ>-<slice id>`. It holds `manifest.json` (see `_schema/run-manifest.schema.json`) and a finished run adds `result.json`.
