---
'@conciv/client': patch
---

Stop halts the reply the instant it is pressed. The chat session now marks the run stopped and cuts the local
stream in the press's own tick, and runs the stop rpc and the history reconcile behind that, instead of keeping
the thread streaming and the composer busy until the engine had torn the run down. A stop the engine refuses
puts the run back as running and hands the error on, and a lifecycle still in flight can no longer put a stopped
run back to running.
