# external_design_query without drowning

`external_design_query` reads what the pairing concluded, as rows. Every number here was measured against the
playground on `/about-us`.

## Three things that will cost you a context window

- **Rows span every revision**, so the table grows with every run. The same page and the same query
  answered 860 edge rows one day and 1,137 the next; one design node answered 5 observation rows, one
  per revision it was seen at. Treat any count here as one reading, not a constant, and pass
  `revision`, or `sort` and `limit`.
- **`from: 'tokens'` measures the live page** rather than reading the store, so it is the one `from`
  that can time out, and it multiplies by width: about thirteen thousand rows on one page, six
  near-identical rows per element and property. Always pass `where`. Note `width` does **not** narrow
  it — measured, 12 rows both with and without `width: 1440` — whereas it does narrow `observations`,
  from 5 rows to 1.
- **`where` is CEL with no string helpers on these columns.** `startsWith(token, "--fore")` fails with
  `found no matching overload for 'startsWith(dyn, string)'`. Use `where` for equality and `grep` for
  substring.

## How a predicate treats a missing column

A row does not carry its null columns into the context the predicate runs against, and a predicate that
reads a column the row does not carry does not match it. So a `where` over a nullable column answers the
rows that carry it and says nothing about the rest.

Rows the predicate could not be evaluated against are counted in `unevaluable` and never dropped, and
`total` counts only the rows that matched — so an answer whose `unevaluable` is empty is the only one
that establishes its own `total`.

## Which source answers which question

- `observations` — one row per node sighting: `name`, `parentKey`, the box in `boxX/boxY/boxW/boxH`,
  `text`, `unitKey`, and the width run it holds for. This is the **fallback** for turning a bare
  `unpaired` ref into something you can build; `external_design_get`'s own `accounted` answers the same question
  in one call and adds the role and the unit count, so reach for this only when `accounted` is empty.
  Measured: `2594:13070` → `Line 15`, box `520, 370, 0, 160`, a hairline rule, which is why nothing on
  the page matched it. Note the box alone does not say it is a rule; `accounted` calls it `graphic`.
- `edges` — where a failed match explains itself. `state` is `matched`, `tentative`, `orphan` or `lost`,
  with `confidence`, `margin` and `refusedTests` naming which band test refused the pair the assignment
  chose.
- `ballots` — the candidates the solve considered. `culled` — the ones dropped before it scored them. A
  design node with a row in neither was never measured at all.
- `findings` and `unexplained` — one row per place a check read a departure, and one per region that
  differs with nothing to explain it, both carrying `sourceFile`, `sourceLine`, `sourceColumn` and
  `component`.
- `assets` — the crops a run kept, each with a path to open in `opens`.
- `runs` — one row per write, with timings, tolerances and the strategy in each slot.

## external_design_components

The `kit` tier lists before the `app` tier, so a small `limit` returns `react` and `lucide-react`
imports and cuts the project's own components off the end. When the catalogue cannot tie components to
routes it says so in `seeds` — measured, `mode: 'uniform'`, `unseeded: "the routes this project states
name no component this catalog knows"` — and then `role` is `null` on every row, the list makes no
page/part split, and its order is near-flat. Prefer `show: '<Name>'` over trusting the top of the list.

A name the list does not hold may still be one the project can import: `show: '<Name>'` falls back to the
exports of the packages `package.json` states as dependencies, and answers that one in `available` with
`standing: 'available'`, the package and version it is exported from and the import line to write, carrying no
`rank`, `renders`, `imports` or `props`, because nothing has rendered it. `from: 'drawn'` reads the same
fallback per asset, where `local.names` is `export` rather than `component` and `local.renders` is `null`.

Measured `obtain` on a shadcn project: `state: 'established'`, `shared.destination: 'src/components/ui'`,
with the `components.json` evidence it read that from.
