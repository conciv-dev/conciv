# external_design_query without drowning

`external_design_query` returns rows in `results` for every `from`. Every number here was measured
against the playground on `/about-us`.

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
- **The stored rows are per frame, not per route.** A route drawn at two device widths holds two
  targets, and one answer holds the rows of one of them: measured on `/team` with the Team design's
  desktop frame `2683:1097` and mobile frame `2683:1096` passed together, `from: 'runs'` answered one
  run row per frame, each under its own frame, and a call naming neither frame answered the one the
  route last paired. Pass `design` to read the other frame, or `revision`, which resolves the frame it
  was written under; every answer says in `design` which frame its rows are of and in `unasked` the
  frames it holds none of. A repair `external_design_check` made is a write of its own frame, so its
  revision is read back by naming it or its frame, never by the route alone.
- **Name the route in `route` or in `page`.** Every stored table is filed under the route the pairing was
  made on, and both `route: '/about-us'` and `page: {tab: '<tab id>', route: '/about-us'}` — the reference
  `external_design_get` and `external_design_check` take — name it; a call from inside a page may name
  neither and reads the route that page is on. `from: 'tokens'` reads the tab of `page` rather than its
  route, because it measures the page that is open.
- **`where` is CEL with no string helpers on these columns.** `startsWith(token, "--fore")` fails with
  `found no matching overload for 'startsWith(dyn, string)'`. Use `where` for equality and `grep` for
  substring.

## How a predicate treats a missing column

What `where` does with a column a row does not carry, and what `unevaluable` and `total` then establish,
is stated in `external_design_query`'s own description, which every caller reads before the call.

## Which source answers which question, and where its columns are stated

The columns of each `from`, by name, are in `references/rows.md`, one section per `from`. What follows is
which question each one answers and what it cost when it was measured.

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

`external_design_components` returns catalog rows in `components`. The `kit` tier comes before the
`app` tier, so a small `limit` can return `react` and `lucide-react` imports and leave out the
project's own components.

`seeds` says whether the order is personalized toward the routes. Measured on the playground with
`@conciv/plugin-tanstack` loaded: `mode: 'personalized'`, `source: 'declared'`, `routes:
['/about-us', '/pricing-01', '/pricing-02', '/team']`, `unseeded: null`, 27 components, `role` `page`
on the four the routes render at the top and `part` on the other 23. `/` is a redirect that declares
no component, so it seeds nothing and is not in `routes` — `routes` names the routes that seeded the
order, never every route the manifest holds. Where nothing ties components to routes, `seeds` says so
instead — `mode: 'uniform'`, `source: null`, `routes: []` and `unseeded` naming which of the two
silences it is — and then `role` is `null` on every row, the list makes no page/part split, and its
order is flat, measured at `0.055556` on each of 18 rows, which is `1/18`. Prefer `show: '<Name>'`
over trusting the top of a flat list.

A row the project declares inside a route file carries `exported: null` and `importLine: null`, with
`why` naming the file and the step that would make it importable. Measured: nine such rows, four of
them the route components themselves. They are in the catalog because `seeds` needs the component to
be **known**, not importable; an import line for one would not work, so there is none rather than a
wrong one.

A name the list does not hold may still be one the project can import: `show: '<Name>'` falls back to the
exports of the packages `package.json` states as dependencies, and answers that one in `available` with
`standing: 'available'`, the package and version it is exported from and the import line to write, carrying no
`rank`, `renders`, `imports` or `props`, because nothing has rendered it. `from: 'drawn'` reads the same
fallback per asset. An accepted export has `local.names: 'export'` and `local.renders: null`.
If the name is too common, names a layer type or conflicts with the asset kind, `local` is null and
`refusedLocal` names the candidate and explains why. See [drawn](rows.md#drawn) for the checks.

Measured `obtain` on a shadcn project: `state: 'established'`, `shared.destination: 'src/components/ui'`,
with the `components.json` evidence it read that from.
