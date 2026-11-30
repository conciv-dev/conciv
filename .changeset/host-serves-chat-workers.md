---
'@conciv/unplugin': patch
---

A Vite host that narrows `server.fs.allow` (SvelteKit does) now serves the chat's highlight and diff workers: the plugin adds the two kits' `dist` folders to the allow list once the host's config is resolved.
