---
'@conciv/app': patch
---

The widget's browser tab and the ui-agent history turn run without Effect: the tab holds `tabs.open` under an `AbortSignal` and retries `tabs.state` with oRPC's retry, and history steps run one at a time on a promise chain.
