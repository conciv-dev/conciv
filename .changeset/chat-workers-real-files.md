---
'@conciv/app': patch
'@conciv/ui-kit-chat': patch
'@conciv/solid-diffs': patch
---

The chat's code highlighter and the diff highlighter run in worker files of their own instead of inline blobs, each built with its dependencies inside and one chunk per grammar, so a code block loads only its own grammar and a host's dev server has nothing new to pre-bundle when a worker starts.
