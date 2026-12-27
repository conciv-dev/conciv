# Where the pairing solve spends its time

Date: 2026-12-23. Measured on `c6c8d6bcba`, after the week's correctness work: the scorer states
disagreement, a disagreement is bounded by its own agreement weight, `extent`'s free agreement is
gone, the refusal is priced as a threshold in log-odds, and the margin is signed. Each of those
changes the candidate set or the cost of a candidate, so nothing older measures this product.

Reproduce with `pnpm run solve-timing` in `packages/plugins/design-experimental`. The script calls
each phase on its own, with the output of the phase before it, so the columns are an attribution
rather than a profile. `whole` is one `runPairing`. Each phase is the best of three passes, because
the first pass pays for JIT and a shared machine; the growth column is the slope of log time against
log candidate count by least squares over all nine pages, so 1 is linear.

## The nine corpus pages

| page              | design nodes | page nodes | candidates | blocks | widest block | cells in it | edges | candidates ms | fit ms | scoring ms | assignment ms | cover ms | whole ms |
| ----------------- | ------------ | ---------- | ---------- | ------ | ------------ | ----------- | ----- | ------------- | ------ | ---------- | ------------- | -------- | -------- |
| chal1-figma3      | 41           | 50         | 328        | 2      | 59           | 3481        | 54    | 0.4           | 1.3    | 0.2        | 0.5           | 0.1      | 6.0      |
| chal1-figma2      | 98           | 114        | 784        | 1      | 212          | 44944       | 111   | 1.5           | 1.7    | 0.5        | 6.5           | 0.1      | 25.3     |
| chal1-figma       | 151          | 162        | 1208       | 1      | 313          | 97969       | 167   | 3.9           | 2.7    | 0.9        | 20.2          | 0.2      | 59.8     |
| chal1-figma-div   | 151          | 160        | 1208       | 1      | 311          | 96721       | 166   | 3.9           | 3.3    | 0.9        | 20.6          | 0.1      | 57.1     |
| tag2-figma5-2     | 296          | 312        | 2368       | 1      | 608          | 369664      | 319   | 13.6          | 3.9    | 1.8        | 150.1         | 0.2      | 325.5    |
| tag2-figma5-2-div | 296          | 301        | 2368       | 1      | 597          | 356409      | 315   | 12.7          | 3.6    | 2.0        | 132.7         | 0.2      | 400.4    |
| chal1-figma4      | 530          | 447        | 4240       | 1      | 976          | 952576      | 564   | 34.1          | 5.6    | 3.0        | 475.5         | 1.0      | 987.6    |
| tag2-figma4-3     | 530          | 545        | 4240       | 2      | 961          | 923521      | 545   | 35.2          | 5.3    | 3.0        | 580.2         | 0.3      | 1170.7   |
| tag2-figma4-3-div | 530          | 489        | 4240       | 1      | 1019         | 1038361     | 543   | 33.7          | 5.2    | 3.2        | 663.0         | 0.6      | 1270.2   |

Candidate count is exactly eight per design node, which is `CANDIDATES_KEPT`, so it is a linear
function of the design's size and the growth column reads the same in either unit.

## What each phase costs, as a share of one `runPairing`

| page              | candidates | fit | scoring | assignment | cover | the rest of whole |
| ----------------- | ---------- | --- | ------- | ---------- | ----- | ----------------- |
| chal1-figma3      | 6%         | 22% | 3%      | 8%         | 1%    | 61%               |
| chal1-figma2      | 6%         | 7%  | 2%      | 26%        | 0%    | 60%               |
| chal1-figma       | 6%         | 5%  | 2%      | 34%        | 0%    | 53%               |
| chal1-figma-div   | 7%         | 6%  | 2%      | 36%        | 0%    | 50%               |
| tag2-figma5-2     | 4%         | 1%  | 1%      | 46%        | 0%    | 48%               |
| tag2-figma5-2-div | 3%         | 1%  | 0%      | 33%        | 0%    | 62%               |
| chal1-figma4      | 3%         | 1%  | 0%      | 48%        | 0%    | 47%               |
| tag2-figma4-3     | 3%         | 0%  | 0%      | 50%        | 0%    | 47%               |
| tag2-figma4-3-div | 3%         | 0%  | 0%      | 52%        | 0%    | 44%               |

"The rest of whole" is not unexplained: `measuredPairing` scores the matrix and solves it **twice**,
blind and then against what settled. On `chal1-figma4`, two score-and-solve passes at 478.5 ms each
plus candidates 34.1 and fit 5.6 is 996.7 against a measured 987.6, and on `tag2-figma4-3` it is
1206.4 against 1170.7. The remainder of the column is the second pass, and the stabiliser, the
settled read and the logging are inside the noise.

## The growth

| phase      | exponent | what it is                                                            |
| ---------- | -------- | --------------------------------------------------------------------- |
| candidates | **1.80** | `nearestCandidates` scores every page node for every design node      |
| fit        | 0.57     | flat: the chance fit draws 4000 random pairs whatever the page's size |
| scoring    | 1.07     | linear: one call per candidate                                        |
| assignment | **2.76** | the super-linear part                                                 |
| cover      | 0.95     | linear                                                                |
| whole      | 2.15     |                                                                       |

**The assignment is the answer to the original question.** It is 8% of the smallest page and about
half of the largest, and 11.8x the candidates costs it about 30x the time, which is the 32x in the
report read at the phase that causes it.

**The candidate shortlist is a second super-linear part, and nobody had named it.** `keepBest`
measures the promise of every page node for every design node, so the work is design x page: 530 x
447 is 237 thousand promise readings on `chal1-figma4`, 34 ms of them. It is small next to the
assignment today and it grows at n^1.8, so on a page an order of magnitude larger it is not small.

## Why the assignment grows like that: the block partition does not partition

`readBlocks` splits the cost matrix into connected components and solves each on its own, and
`buildMatrix` allocates a dense `(rows + columns)` square per block. On seven of the nine pages there
is **one** block, and it holds all but one of the nodes: 976 of 977 on `chal1-figma4`, which is
952,576 cells in a single dense matrix, and 1,038,361 on `tag2-figma4-3-div`. The partition cannot
help, because a design node's eight candidates overlap its neighbours' and the overlap chains the
whole page into one component.

So the cost is one dense assignment over the whole page, not many small ones, and the exponent is
the solver's own on a dense square. That is where an optimisation would have to look, and it is
measured rather than guessed: a sparser matrix, a partition that holds, or a solver that reads the
eight candidates a seat actually has rather than a row of a thousand.

## What this does not say

It does not say the assignment is wrong, or that any of it should change. It is a baseline: the next
change can say whether it moved, per phase and per page, by running the same command.
