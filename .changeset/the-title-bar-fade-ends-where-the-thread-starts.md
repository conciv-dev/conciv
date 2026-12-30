---
'@conciv/app': patch
---

The title bar's fade over the thread now ends exactly where the thread's first line starts, so no readable text ever renders inside it. The fade used to ramp to full opacity 20px below the bar's own edge while the scrollport reserved only the bar's height, which washed out the top of the first message whenever the bar was open, and at a narrow panel in every fold state. The fade is also no longer a function of the fold, so folding the bar stops repainting the whole thread's mask on every frame.
