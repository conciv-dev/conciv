---
'@conciv/backend-defaults': patch
---

A browser that arrives holding a token the engine no longer trusts reaches the login instead of an unreachable engine: any socket upgrade now opens whatever token it carries, and the socket serves only the auth procedures until a trust frame or a login code admits it.
