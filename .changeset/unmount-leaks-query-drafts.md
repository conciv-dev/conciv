---
'@conciv/app': patch
---

An unmounted widget no longer stays in memory: its queries, its drafts database and its page vitals let go of it, and a draft saved as it closes is kept.
