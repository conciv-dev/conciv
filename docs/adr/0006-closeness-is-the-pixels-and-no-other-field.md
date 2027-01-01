# ADR-0006: closeness is the pixels, and every other field says it is not

Status: accepted (2027-01-02)

## Context

A builder choosing between two builds of one section asks one question: which is closer to the design.
The shipped skill pointed that reader at `verdict`, `departures`, `unpaired` and `quality.score`. None of
them is a measurement of the page against the design: the first three are read off what the check stood
behind and what the pairing reached, and `quality.score` is GOSPA over seats taken and refused, which is
coverage and confidence. A tool with no opinion is used with care; one with a confident wrong opinion is
not.

## Decision

`pixels.compared.differing`, read together with `pixels.compared.text.differing`, is the one figure of the
check's answer that says how far the page is from the design, and the one field a builder ranks two builds
of one region by. It is named as that in the shipped skill and in `measures.closeness` of the answer
itself.

No new score is added. Every other count a reader reaches for states in its own answer what it measures and
that it ranks nothing: `measures.verdict`, `measures.departures` and `measures.unpaired` for the three that
have no record of their own, and `quality.measures` for the score, which keeps the statement it already
carried about correctness and gains one about closeness.

`quality.score` keeps being surfaced. It is not wrong; it answers coverage and confidence, which is a
question a reader has, and bending it into an accuracy score would lose that answer as well as the warning.

## Consequences

The one field that ranks is a raw pixel count with conditions attached — the same region at the same scale
from the same design source, and `pixels.compared.outside` reading `left: 'nothing'`, without which it is a
floor that can fall while the page moves further away. Those conditions are stated where the figure is,
because a figure that only sometimes ranks and does not say when is the defect this ADR closes, one field
along.

## Evidence

Measured 2027-01-01 over four sections of one Figma design built two ways, the same instrument, one run per
pair. `differing` of the tooled build against the control: Verify Email `3678:6017` 42 against 1,997; Top
Bar `3435:16423` 176 against 381; Dialog `3528:1688` 7,588 against 482,703; Two Factor `3575:94` 45 against 50. Against that order, `quality.score` ranked the pair the other way round on Top Bar (0.938 against
0.970), `unpaired` on Top Bar (1 against 0), and `departures` on Two Factor (10 against 0) while tying on
Verify Email (0 against 0). `verdict` orders nothing at all: it is one word, and two builds of one section
commonly answer the same one.
