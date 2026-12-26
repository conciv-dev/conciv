---
'@conciv/app': patch
---

A draft whose stored pieces are swept away while it is being written is no longer published without them: the retry that follows a repair now asks for the same guarantee as the first write, and when the repaired pieces have gone missing again the draft already stored is left as it is, instead of a document whose text a later reader sees as empty. A draft store that has been disposed also answers with no blob URL for a reference whose URL the caller still holds, since that URL was revoked when the store went away.
