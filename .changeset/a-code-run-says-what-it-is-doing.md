---
'@conciv/types': patch
'@conciv/ui-kit-chat': patch
'@conciv/ui-kit-chat-tools': patch
---

A code run tells you what it is doing while it runs. The render-time fold that already re-attaches a program's calls as child rows now also hands the run's console lines and status to the call that ran it, and the code-run card reads them back as a transcript: one chronological stream of console lines and external calls, each stamped, each call carrying its status and duration, a call placed at its start so no settled row ever moves. The header counts lines and calls on its right edge and names failures, so a collapsed card cannot hide a broken run, and a run the user stopped says `cancelled` where a finished one says `ok`. The script folds below the feed. Rows append into a bounded viewport that follows the newest line while the run is live and releases the moment the reader scrolls away. The chat kit grows the `Transcript` parts the card composes, reusing the kit's own follow-the-newest-line behaviour.
