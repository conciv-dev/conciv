# The first real matcher, measured on this corpus

Written by `test/it/corpus-bench.it.test.ts`; rerun that file to regenerate it.

`matched` is a gold link the mapping produced, `missed` a gold-bearing node it left unpaired, `error` a
gold-bearing node it paired to the wrong partner, and `spurious` a node with no gold label at all that it
paired anyway. `old` is `matched / (matched + missed + error)`, the reference rate computed the way the
reference computed it, and `ref` is what `pair.mjs` scored. `recall` is the share of gold links whose true
partner survived candidate generation, so it is the ceiling the scorer could reach on that page. `flips` is
the number of pairs that moved when one name was rewritten and one node was given a new parent.

| page | matched | missed | error | spurious | old | ref | delta | flips | recall |
|---|---|---|---|---|---|---|---|---|---|
| chal1-figma | 125 | 2 | 6 | 18 | 0.940 | 0.962 | -0.022 | 2 | 0.955 |
| chal1-figma-div | 112 | 2 | 16 | 20 | 0.862 | 0.877 | -0.015 | 1 | 0.877 |
| chal1-figma2 | 98 | 0 | 0 | 0 | 1.000 | 0.990 | +0.010 | 0 | 1.000 |
| chal1-figma3 | 36 | 0 | 1 | 4 | 0.973 | 0.946 | +0.027 | 0 | 0.973 |
| chal1-figma4 | 326 | 39 | 31 | 67 | 0.823 | 0.970 | -0.147 | 22 | 0.997 |
| tag2-figma4-3 | 524 | 0 | 6 | 0 | 0.989 | 0.994 | -0.005 | 0 | 1.000 |
| tag2-figma4-3-div | 400 | 26 | 45 | 31 | 0.849 | 0.900 | -0.051 | 4 | 0.981 |
| tag2-figma5-2 | 296 | 0 | 0 | 0 | 1.000 | 0.997 | +0.003 | 1 | 1.000 |
| tag2-figma5-2-div | 247 | 0 | 33 | 8 | 0.882 | 0.875 | +0.007 | 0 | 0.979 |
| **all nine** | 2164 | 69 | 138 | 148 | 0.913 | | | 30 | |

## The weights the pages measured

Each weight is the log of what the term reaches on a node's best candidate over what it reaches on a random
pair drawn from the same page, so a zero means the term said nothing a coin could not. `shift` is the modal
centre delta subtracted before geometry, `scale` the Gaussian width geometry is read against, and `dropped`
the candidate pairs that candidate generation discarded.

| page | nearness | overlap | text | label | family | mark | extent | shift | scale | dropped |
|---|---|---|---|---|---|---|---|---|---|---|
| chal1-figma | 4.08 | 4.72 | 2.94 | 2.36 | 0.98 | 3.28 | 0.63 | -0.1, 0.0 | 121 | 23254 |
| chal1-figma-div | 4.05 | 4.67 | 2.94 | 2.36 | 0.95 | 2.92 | 0.62 | -0.1, 0.0 | 121 | 22952 |
| chal1-figma2 | 3.48 | 4.28 | 3.51 | 2.96 | 0.60 | 0.00 | 0.67 | -0.3, -0.0 | 50 | 10388 |
| chal1-figma3 | 3.09 | 3.25 | 3.44 | 2.83 | 0.61 | 0.00 | 1.01 | 0.1, 1.5 | 110 | 1722 |
| chal1-figma4 | 4.91 | 5.18 | 4.13 | 2.68 | 0.42 | 0.00 | 0.87 | -0.1, 0.2 | 30 | 232670 |
| tag2-figma4-3 | 4.73 | 5.03 | 4.68 | 2.99 | 0.38 | 0.00 | 1.01 | -0.2, 0.2 | 28 | 284610 |
| tag2-figma4-3-div | 5.08 | 5.63 | 4.28 | 2.70 | 0.39 | 0.00 | 0.99 | -0.2, 2.1 | 28 | 254930 |
| tag2-figma5-2 | 4.88 | 5.33 | 4.24 | 3.27 | 0.53 | 0.00 | 1.06 | -0.1, 0.3 | 38 | 89984 |
| tag2-figma5-2-div | 4.75 | 5.18 | 4.31 | 3.29 | 0.56 | 0.00 | 1.06 | -0.1, 0.3 | 39 | 86728 |
