---
'@conciv/cli': patch
'@conciv/errors': patch
---

A tab-liveness pre-flight that cannot be answered no longer costs the call behind it. Before handing a
call to a dev server, the hub asks every engine whether it holds the named tab or session, with a fixed
2 s budget, while the call it guards carries no timeout at all. One engine busy with a heavy call would
miss that 2 s window, the hub would find no owner, and the call was refused before it reached any
socket, so a caller that had just sent tens of kilobytes of payload had no way to know whether any of
it had arrived.

An engine whose lookup could not be answered is now asked once more, and only when no engine answered
that it holds the tab, so the fast path is untouched and a momentarily busy engine costs the call
nothing. The lookup carries its three answers apart in its own type: it holds the tab, it does not, or
it could not be asked. When the second ask fails too, `TAB_LOOKUP_FAILED` now states what became of the
call — that it was sent to no engine, so nothing it carried was received and nothing acted on it — which
is the fact the caller needed to send it again without first probing for its own payload.
