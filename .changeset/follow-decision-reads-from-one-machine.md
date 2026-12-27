---
'@conciv/ui-kit-chat': patch
---

A live code block's decision to follow the newest line is one pure machine with three named states - following, handed-over, reader-driving - instead of three overlapping flags read across two callbacks. No behaviour changes: the journeys that prove a reader keeps their place are untouched, and the two cases that needed a browser to reach, a shifted space at the end and a first movement of one pixel, are now unit tests on the machine.
