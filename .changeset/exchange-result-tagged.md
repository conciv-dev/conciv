---
'@conciv/protocol': minor
'@conciv/backend-defaults': patch
'@conciv/client': patch
---

The code-exchange result (`ExchangeResultSchema`, the answer of `auth.exchange` and `requestTrustWithCode`) is a union tagged on `type`: `{type: 'trusted', token}` or `{type: 'refused', reason: 'mismatch' | 'expired'}`, in place of `{token}` or `{refused}`.
