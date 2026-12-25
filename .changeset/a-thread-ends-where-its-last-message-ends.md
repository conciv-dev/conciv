---
'@conciv/ui-kit-chat': patch
'@conciv/ui-kit-system': patch
'@conciv/app': patch
---

The chat thread no longer scrolls past its last message into empty space, and no longer offers "Latest" while the newest reply is already the last thing rendered. Two decorations inside the thread's scroller were holding the position of something that had moved: the row hover highlight kept the translate of the last row it sat on, and a trace's run rail kept its `--rail-bottom` when the run ended or the trace folded. Both are hidden by opacity rather than removed, and an absolutely positioned box still occupies scrollable layout at `opacity: 0`, so the scroller ran down to whichever sat lowest. Each now draws inside a layer that clips, so no offset it is given can reach past the content.

Pressing "Latest" after the pane is resized now lands on the end the thread has, instead of stopping short of it: the browser's own smooth scroll could still be easing toward a target the resize had invalidated, and every re-landing path then declined to correct the frames it produced.

A collapsible closes whether or not it may animate. Its height collapse was performed only by an animation, which `prefers-reduced-motion: reduce` disables, so readers with reduced motion closed a section and kept every pixel of its height with its contents hidden. The closed state now sets that height itself and the animation only eases between the two.

A turn carrying a fenced code block is estimated as the capped block it renders as, rather than as wrapped prose of the same character count, so the thread's scrollbar states its length honestly while turns are still unmeasured.
