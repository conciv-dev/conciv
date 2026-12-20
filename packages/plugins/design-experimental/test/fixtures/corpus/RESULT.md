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
| chal1-figma | 125 | 3 | 5 | 18 | 0.940 | 0.962 | -0.022 | 0 | 0.955 |
| chal1-figma-div | 112 | 3 | 15 | 20 | 0.862 | 0.877 | -0.015 | 1 | 0.877 |
| chal1-figma2 | 98 | 0 | 0 | 0 | 1.000 | 0.990 | +0.010 | 0 | 1.000 |
| chal1-figma3 | 36 | 0 | 1 | 4 | 0.973 | 0.946 | +0.027 | 0 | 0.973 |
| chal1-figma4 | 366 | 21 | 9 | 40 | 0.924 | 0.970 | -0.046 | 5 | 0.997 |
| tag2-figma4-3 | 524 | 0 | 6 | 0 | 0.989 | 0.994 | -0.005 | 0 | 1.000 |
| tag2-figma4-3-div | 415 | 22 | 34 | 27 | 0.881 | 0.900 | -0.019 | 6 | 0.981 |
| tag2-figma5-2 | 296 | 0 | 0 | 0 | 1.000 | 0.997 | +0.003 | 0 | 1.000 |
| tag2-figma5-2-div | 247 | 0 | 33 | 7 | 0.882 | 0.875 | +0.007 | 0 | 0.979 |
| **all nine** | 2219 | 49 | 103 | 116 | 0.936 | | | 12 | |

## The weights the pages measured

Each weight is the log of what the term reaches on a node's best candidate over what it reaches on a random
pair drawn from the same page, so a zero means the term said nothing a coin could not. `shift` is the modal
centre delta subtracted before geometry, `scale` the Gaussian width geometry is read against, and `dropped`
the candidate pairs that candidate generation discarded.

| page | geometry | text | label | family | mark | extent | shift | scale | dropped |
|---|---|---|---|---|---|---|---|---|---|
| chal1-figma | 4.35 | 0.00 | 0.00 | 0.98 | 3.28 | 0.63 | -0.1, 0.0 | 121 | 23254 |
| chal1-figma-div | 4.31 | 0.00 | 0.00 | 0.95 | 2.92 | 0.62 | -0.1, 0.0 | 121 | 22952 |
| chal1-figma2 | 3.78 | 0.00 | 0.00 | 0.60 | 0.00 | 0.67 | -0.3, -0.0 | 50 | 10388 |
| chal1-figma3 | 3.16 | 0.00 | 0.00 | 0.61 | 0.00 | 1.01 | 0.1, 1.5 | 110 | 1722 |
| chal1-figma4 | 5.03 | 0.00 | 0.00 | 0.42 | 0.00 | 0.87 | -0.1, 0.2 | 30 | 232670 |
| tag2-figma4-3 | 4.86 | 0.00 | 0.00 | 0.38 | 0.00 | 1.01 | -0.2, 0.2 | 28 | 284610 |
| tag2-figma4-3-div | 5.29 | 0.00 | 0.00 | 0.39 | 0.00 | 0.99 | -0.2, 2.1 | 28 | 254930 |
| tag2-figma5-2 | 5.07 | 0.00 | 0.00 | 0.53 | 0.00 | 1.06 | -0.1, 0.3 | 38 | 89984 |
| tag2-figma5-2-div | 4.93 | 0.00 | 0.00 | 0.56 | 0.00 | 1.06 | -0.1, 0.3 | 39 | 86728 |

## Why `nearness` and `overlap` are one term

Summing log-likelihood ratios assumes the terms are conditionally independent given the match, and Winkler
2006 lists a violation of that assumption as the first practical failure of the model. These two read the same
two boxes, so the assumption was measured rather than taken, and the measurement below is why they now enter
the sum once, as the mean of the two readings under the name `geometry`. `r` is the correlation between them over
the candidate pairs the page generated. `shared` is the mutual information between them, and `truth` what each
carries about the gold link, both over eight equal-frequency bins and in bits. `gain` is what each still
carries about the gold link once the other is known, so a near-zero gain is a term the sum is counting twice.
`disjoint` is the share of candidate pairs whose boxes do not meet at all, where `overlap` is pinned at zero
and can say nothing; the last column is the gain of `overlap` over `nearness` on the remaining pairs alone, so
a term that only earns its place where the boxes meet would show it there and nowhere else.
`floor` is the same gain measured against a shuffled truth, averaged over five shuffles: the bias a plug-in
estimate over finite bins shows when there is nothing to find. A gain at its floor is a gain of nothing.

| page | pairs | r | shared | truth: nearness | truth: overlap | gain: nearness | gain: overlap | disjoint | gain: overlap, meeting only | floor |
|---|---|---|---|---|---|---|---|---|---|---|
| chal1-figma | 1208 | 0.896 | 0.679 | 0.377 | 0.373 | 0.011 | 0.007 | 0.647 | 0.031 | 0.008 |
| chal1-figma-div | 1208 | 0.895 | 0.664 | 0.344 | 0.321 | 0.025 | 0.003 | 0.647 | 0.048 | 0.008 |
| chal1-figma2 | 784 | 0.814 | 0.730 | 0.417 | 0.397 | 0.048 | 0.028 | 0.599 | 0.014 | 0.019 |
| chal1-figma3 | 328 | 0.858 | 0.571 | 0.370 | 0.325 | 0.068 | 0.023 | 0.558 | 0.109 | 0.051 |
| chal1-figma4 | 4240 | 0.898 | 0.725 | 0.279 | 0.278 | 0.019 | 0.019 | 0.594 | 0.050 | 0.006 |
| tag2-figma4-3 | 4240 | 0.914 | 0.892 | 0.290 | 0.270 | 0.035 | 0.016 | 0.502 | 0.040 | 0.005 |
| tag2-figma4-3-div | 4240 | 0.880 | 0.668 | 0.236 | 0.199 | 0.078 | 0.041 | 0.542 | 0.055 | 0.006 |
| tag2-figma5-2 | 2368 | 0.878 | 0.579 | 0.370 | 0.380 | 0.033 | 0.043 | 0.568 | 0.040 | 0.008 |
| tag2-figma5-2-div | 2368 | 0.878 | 0.617 | 0.342 | 0.320 | 0.039 | 0.017 | 0.579 | 0.027 | 0.008 |

## Does text help or hurt: five configurations of the text term

Written by the same test, one configuration per case, each appending its own block. `dice` is the bigram dice
the matcher shipped with, fed straight into the assignment cost. `none` takes the text term out of the cost and
leaves `label`, which reads the design layer name against the DOM node's text, so content still reaches the
cost through that channel. `levels` is Winkler 1989's three levels, agree / disagree / missing: agreement is
exact equality of the normalised strings, both weights are measured the way every other weight here is, and the
missing level sits where those two weights put zero, so a pair with text on one side only is evidence about
nothing. `frequency` weights an agreement by how rare the agreeing string is in this design file and this page
(Winkler 1989 eqs 3.1a/3.1b), divided by the page's typical weight so no single rare string can carry a pair.
`blind` drops text and label both, which is the GVT and GUIPilot design: no content in the assignment cost at
all.

`blind` is the one the matcher keeps. Seven of the nine pages score the same under all five, three of the four
`-div` pages included; the whole difference lives on the two largest pages and never exceeds two gold links out
of 2371, which is under a thousandth and below anything nine pages can resolve. So the configurations are one
measurement, and the simplest of them wins: no content in the cost at all. It costs one gold link on
`tag2-figma4-3-div` against `dice`, and it buys a text comparison that owes the pairing nothing, which is what
lets a matched pair whose copy differs be reported as a finding rather than scored as a demerit. The four
losers stay selectable, `KEPT_TEXT` names the winner, and the per-page rows below are why.

`agreeGivenMatch` is the share of text-bearing design nodes that have an exactly agreeing candidate,
`agreeByChance` the same share over random text-bearing pairs from the page, and `onAgreement` /
`onDisagreement` are their log ratios, the weight the model gives each level. `missingLevel` is where a pair
with text on one side only sits between those two weights. `typicalWeight` is the mean log frequency weight
over random text-bearing pairs, the divisor that keeps a rare string in scale. `weight: text` and
`weight: label` are what those two terms measured on that page under that configuration, so a block of zeroes
is a channel the cost cannot hear and the numbers beside it are what the channel was worth when it could.
### text: `blind`

| page | matched | missed | error | spurious | old | flips | weight: text | weight: label |
|---|---|---|---|---|---|---|---|---|
| chal1-figma | 125 | 3 | 5 | 18 | 0.940 | 0 | 0.00 | 0.00 |
| chal1-figma-div | 112 | 3 | 15 | 20 | 0.862 | 1 | 0.00 | 0.00 |
| chal1-figma2 | 98 | 0 | 0 | 0 | 1.000 | 0 | 0.00 | 0.00 |
| chal1-figma3 | 36 | 0 | 1 | 4 | 0.973 | 0 | 0.00 | 0.00 |
| chal1-figma4 | 366 | 21 | 9 | 40 | 0.924 | 5 | 0.00 | 0.00 |
| tag2-figma4-3 | 524 | 0 | 6 | 0 | 0.989 | 0 | 0.00 | 0.00 |
| tag2-figma4-3-div | 415 | 22 | 34 | 27 | 0.881 | 6 | 0.00 | 0.00 |
| tag2-figma5-2 | 296 | 0 | 0 | 0 | 1.000 | 0 | 0.00 | 0.00 |
| tag2-figma5-2-div | 247 | 0 | 33 | 7 | 0.882 | 0 | 0.00 | 0.00 |
| **all nine** | 2219 | 49 | 103 | 116 | 0.936 | 12 |  |  |
### text: `dice`

| page | matched | missed | error | spurious | old | flips | weight: text | weight: label |
|---|---|---|---|---|---|---|---|---|
| chal1-figma | 125 | 3 | 5 | 18 | 0.940 | 2 | 2.94 | 2.36 |
| chal1-figma-div | 112 | 3 | 15 | 20 | 0.862 | 1 | 2.94 | 2.36 |
| chal1-figma2 | 98 | 0 | 0 | 0 | 1.000 | 0 | 3.51 | 2.96 |
| chal1-figma3 | 36 | 0 | 1 | 4 | 0.973 | 0 | 3.44 | 2.83 |
| chal1-figma4 | 366 | 21 | 9 | 40 | 0.924 | 5 | 4.13 | 2.68 |
| tag2-figma4-3 | 524 | 0 | 6 | 0 | 0.989 | 2 | 4.68 | 2.99 |
| tag2-figma4-3-div | 416 | 23 | 32 | 28 | 0.883 | 4 | 4.28 | 2.70 |
| tag2-figma5-2 | 296 | 0 | 0 | 0 | 1.000 | 0 | 4.24 | 3.27 |
| tag2-figma5-2-div | 247 | 0 | 33 | 7 | 0.882 | 0 | 4.31 | 3.29 |
| **all nine** | 2220 | 50 | 101 | 117 | 0.936 | 14 |  |  |
### text: `none`

| page | matched | missed | error | spurious | old | flips | weight: text | weight: label |
|---|---|---|---|---|---|---|---|---|
| chal1-figma | 125 | 3 | 5 | 18 | 0.940 | 2 | 0.00 | 2.36 |
| chal1-figma-div | 112 | 3 | 15 | 20 | 0.862 | 1 | 0.00 | 2.36 |
| chal1-figma2 | 98 | 0 | 0 | 0 | 1.000 | 0 | 0.00 | 2.96 |
| chal1-figma3 | 36 | 0 | 1 | 4 | 0.973 | 0 | 0.00 | 2.83 |
| chal1-figma4 | 365 | 21 | 10 | 40 | 0.922 | 2 | 0.00 | 2.68 |
| tag2-figma4-3 | 524 | 0 | 6 | 0 | 0.989 | 0 | 0.00 | 2.99 |
| tag2-figma4-3-div | 414 | 23 | 34 | 28 | 0.879 | 0 | 0.00 | 2.70 |
| tag2-figma5-2 | 296 | 0 | 0 | 0 | 1.000 | 0 | 0.00 | 3.27 |
| tag2-figma5-2-div | 247 | 0 | 33 | 7 | 0.882 | 0 | 0.00 | 3.29 |
| **all nine** | 2217 | 50 | 104 | 117 | 0.935 | 5 |  |  |
### text: `levels`

| page | matched | missed | error | spurious | old | flips | weight: text | weight: label |
|---|---|---|---|---|---|---|---|---|
| chal1-figma | 125 | 3 | 5 | 18 | 0.940 | 2 | 0.12 | 2.36 |
| chal1-figma-div | 112 | 3 | 15 | 20 | 0.862 | 1 | 0.12 | 2.36 |
| chal1-figma2 | 98 | 0 | 0 | 0 | 1.000 | 0 | 0.18 | 2.96 |
| chal1-figma3 | 36 | 0 | 1 | 4 | 0.973 | 0 | 0.47 | 2.83 |
| chal1-figma4 | 365 | 21 | 10 | 38 | 0.922 | 5 | 0.17 | 2.68 |
| tag2-figma4-3 | 524 | 0 | 6 | 0 | 0.989 | 0 | 0.17 | 2.99 |
| tag2-figma4-3-div | 416 | 23 | 32 | 28 | 0.883 | 2 | 0.17 | 2.70 |
| tag2-figma5-2 | 296 | 0 | 0 | 0 | 1.000 | 0 | 0.30 | 3.27 |
| tag2-figma5-2-div | 247 | 0 | 33 | 7 | 0.882 | 0 | 0.31 | 3.29 |
| **all nine** | 2219 | 50 | 102 | 115 | 0.936 | 10 |  |  |

| page | agreeGivenMatch | agreeByChance | onAgreement | onDisagreement | missingLevel | typicalWeight |
|---|---|---|---|---|---|---|
| chal1-figma | 1.000 | 0.115 | 2.165 | -8.172 | 0.791 |  |
| chal1-figma-div | 1.000 | 0.103 | 2.275 | -8.186 | 0.782 |  |
| chal1-figma2 | 1.000 | 0.061 | 2.805 | -8.232 | 0.746 |  |
| chal1-figma3 | 0.867 | 0.047 | 2.923 | -1.967 | 0.402 |  |
| chal1-figma4 | 0.990 | 0.025 | 3.666 | -4.549 | 0.554 |  |
| tag2-figma4-3 | 0.990 | 0.022 | 3.818 | -4.553 | 0.544 |  |
| tag2-figma4-3-div | 0.990 | 0.028 | 3.573 | -4.547 | 0.560 |  |
| tag2-figma5-2 | 0.987 | 0.014 | 4.236 | -4.355 | 0.507 |  |
| tag2-figma5-2-div | 0.987 | 0.011 | 4.498 | -4.358 | 0.492 |  |
### text: `frequency`

| page | matched | missed | error | spurious | old | flips | weight: text | weight: label |
|---|---|---|---|---|---|---|---|---|
| chal1-figma | 125 | 3 | 5 | 18 | 0.940 | 1 | 3.26 | 2.36 |
| chal1-figma-div | 112 | 3 | 15 | 20 | 0.862 | 2 | 3.33 | 2.36 |
| chal1-figma2 | 98 | 0 | 0 | 0 | 1.000 | 0 | 3.66 | 2.96 |
| chal1-figma3 | 36 | 0 | 1 | 4 | 0.973 | 0 | 3.44 | 2.83 |
| chal1-figma4 | 366 | 21 | 9 | 40 | 0.924 | 5 | 4.25 | 2.68 |
| tag2-figma4-3 | 524 | 0 | 6 | 0 | 0.989 | 2 | 4.82 | 2.99 |
| tag2-figma4-3-div | 416 | 23 | 32 | 28 | 0.883 | 4 | 4.34 | 2.70 |
| tag2-figma5-2 | 296 | 0 | 0 | 0 | 1.000 | 0 | 4.24 | 3.27 |
| tag2-figma5-2-div | 247 | 0 | 33 | 7 | 0.882 | 0 | 4.31 | 3.29 |
| **all nine** | 2220 | 50 | 101 | 117 | 0.936 | 14 |  |  |

| page | agreeGivenMatch | agreeByChance | onAgreement | onDisagreement | missingLevel | typicalWeight |
|---|---|---|---|---|---|---|
| chal1-figma |  |  |  |  |  | 2.241 |
| chal1-figma-div |  |  |  |  |  | 2.109 |
| chal1-figma2 |  |  |  |  |  | 2.770 |
| chal1-figma3 |  |  |  |  |  | 3.466 |
| chal1-figma4 |  |  |  |  |  | 4.746 |
| tag2-figma4-3 |  |  |  |  |  | 4.647 |
| tag2-figma4-3-div |  |  |  |  |  | 4.705 |
| tag2-figma5-2 |  |  |  |  |  | 4.884 |
| tag2-figma5-2-div |  |  |  |  |  | 4.900 |
