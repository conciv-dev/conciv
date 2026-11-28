---
'@conciv/app': patch
'@conciv/backend': patch
'@conciv/backend-app-api': patch
'@conciv/backend-defaults': patch
'@conciv/backend-plugin-api': patch
'@conciv/backend-test-utils': patch
'@conciv/cli': patch
'@conciv/client': patch
'@conciv/errors': patch
'@conciv/grab': patch
'@conciv/harness': patch
'@conciv/home': patch
'@conciv/it': patch
'@conciv/plugin-design': patch
'@conciv/plugin-ios': patch
'@conciv/plugin-page': patch
'@conciv/plugin-recorder': patch
'@conciv/plugin-tanstack': patch
'@conciv/plugin-test-runner': patch
'@conciv/plugin-try-it': patch
'@conciv/plugin-whiteboard': patch
'@conciv/protocol': patch
'@conciv/serve': patch
'@conciv/simulation': patch
'@conciv/skills': patch
'@conciv/solid-diffs': patch
'@conciv/solid-streamdown': patch
'@conciv/storage-history': patch
'@conciv/try': patch
'@conciv/types': patch
'@conciv/ui-kit-chat-tools': patch
'@conciv/ui-kit-system': patch
'@conciv/ui-kit-tap': patch
'@conciv/ui-kit-terminal': patch
'@conciv/unplugin': patch
---

Every package declares `sideEffects`: `false`, or the narrowest list of files that run something at load (CSS, worker and CLI entries, the Next.js widget start, the mascot's GSAP plugin registration, the page plugin's hot-update listener, the engine's module digest probe), so bundlers drop the modules a host does not use. Error catalogs and pure factories carry `@__PURE__` / `@__NO_SIDE_EFFECTS__` annotations.
