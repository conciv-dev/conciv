---
'@conciv/app': patch
---

A widget the host page unmounts leaves no query collection timer behind. The query client used to clear its cache while fetches were still in flight: removing a query destroys it, which cancels its fetch, and the cancelled fetch's own `finally` armed a fresh five-minute collection timer on a query no cache held any more, so nothing could clear it. For five minutes after every unmount that orphaned timer kept the query, its observers and, through the closures its options capture, the whole detached panel alive — measured at 471 detached DOM nodes, 157 event listeners and about 3.9 MB per mount-open-unmount cycle, with exactly five surviving 300 s timers per cycle. The client now cancels every query first and clears the cache once those cancellations have settled, which leaves no timer at all and takes the same cycle to 47 nodes, 16 listeners and 630 KB.
