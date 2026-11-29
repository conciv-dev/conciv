---
'@conciv/app': patch
'@conciv/ui-kit-chat': patch
'@conciv/solid-diffs': patch
---

The chat's code highlighter and the diff highlighter run in worker files of their own instead of inline blobs, so the host's bundler loads only the grammar a code block needs; diagrams lay out with dagre, so a flowchart no longer loads ELK.
