---
'@conciv/plugin-design-experimental': patch
---

The debug line a page measurement writes now names the browser tab it measured, the frame widths it
asked for and the viewport boundaries it sampled against, so two samples of one route can be told
apart by the page and the breakpoints behind them rather than by their widths alone.
