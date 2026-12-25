---
'@conciv/backend-defaults': patch
---

A trusted-browsers file the engine cannot read no longer reads as "nobody is trusted". A failed read is now a failed read: the engine logs it with its cause and keeps the rows it last read, so a single transient `EIO`, `EMFILE` or half-written file no longer closes every live browser socket with "this browser is no longer trusted" and refuses every reconnection. Only a reading that succeeded can revoke, and a grant that cannot be written answers the caller as an engine failure instead of dying as a defect. Closing the watch now lets go of everything it took: the file watch, every socket it held and every expiry timer it scheduled, so an engine disposed in-process leaves nothing behind.
