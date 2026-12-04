---
'@conciv/app': patch
'@conciv/plugin-recorder': patch
---

A session opened on a plugin view or on settings loads the chat screen in the background, so the Chat tab and a plugin's
Send to agent (the Recorder's screen recording note) show the chat without waiting for its code to load.
