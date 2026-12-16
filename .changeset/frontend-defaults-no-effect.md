---
'@conciv/app': patch
---

The widget's browser tab and the ui-agent history turn run without Effect: the tab holds `tabs.open` under an `AbortSignal` and retries `tabs.state` only while the engine answers UNAVAILABLE, on the connection's own transport retry, and history steps run one at a time on a promise chain.
