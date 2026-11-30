---
'@conciv/backend': patch
---

The claude harness passes USER and LOGNAME to the claude CLI, so on macOS it finds its Keychain login instead of answering "Your Claude session has expired".
