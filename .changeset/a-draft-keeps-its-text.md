---
'@conciv/app': patch
---

An image whose bytes are gone for good no longer lets a draft be published over good text. The write that follows a repair asks the store to publish only over the references it could not put back, so a text piece swept away between the check and the publication rejects the write and the stored draft is left as it was, where before the unrepairable image made the whole retry permissive and a later reader saw the text as empty.

A write the store refuses no longer leaves the typed text with nowhere to go. The editor goes back to unsaved when a refusal rolls its value back, so the next flush — the one a page leaving or a widget unmounting runs — writes it again, and the flush an unmounting widget runs now keeps the leaving copy first, so a refusal there leaves a copy to come back to instead of the older text.

A draft store that has been disposed keeps no text either: an upload or a read that answers after the widget has gone no longer refills the caches the store emptied on its way out.
