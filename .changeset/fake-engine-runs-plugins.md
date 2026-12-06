---
'@conciv/errors': patch
---

The `test-kit` catalog has `FAKE_UNSUPPORTED`: the fake engine fails with it, naming the domain, when a plugin it runs calls a host service it does not model (jobs, images, integrations, servers, bundler, logs, child processes). It also has `FAKE_HOST_FAILED`: every call that needs the fake engine's plugin host fails with it when that host could not start.
