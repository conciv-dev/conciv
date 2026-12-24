---
'@conciv/ui-kit-chat': patch
---

A live code block's follow-the-newest-line behaviour moved out of the component file into `behaviors/`, beside the machine that decides it, and `createReaderInput` kept only what two consumers share: it reports a reader's input and answers whether a pointer is held. The thread's own reading of whose scroll it is, four states it alone consults, now lives with the thread. No behaviour changes.
