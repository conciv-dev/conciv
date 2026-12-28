---
name: Design
description: Build a page from a Figma design, or check a page against the one it was built from, with the design_get, design_check, design_query and design_components tools. Covers which call comes first, what to do when a region pairs to nothing, and which of the tools' absences are yours to act on. Load it before your first design_get call.
---

# Working from a design

These tools pair a Figma region against a page by matching. Nothing is anchored by construction: the
design has no id in your markup, so every statement here rests on a pair the tool scored. That is why
the answers talk so much about what they could not establish, and why a run with nothing in `hints`
is usually a pairing that found nothing rather than a design that states nothing.

## First call, always

```
design_get({design: '<the figma url>', page: null, region: null, document: null})
```

- `design` takes one URL or an array of them. The URL's `node-id` is the region.
- `page: null` works: the page is the tab your call came from. `region: null` works: the region is the
  node the URL names.
- It pairs the design and the page and **stores the pairing**. A later call on an unchanged page reads
  that pairing back instead of matching again.

Then read the answer in this order: `unreached` and `unread` (did the design even arrive), `unpaired`
(what has no counterpart), `hints` (what the design states that the page does not honour), `places`
(where in your source each of those lives).

`design_get` is also the only call that takes a design. Everything else works off what it stored.

## Reading a design, or checking a page against it

|                     | `design_get`                   | `design_check`                         |
| ------------------- | ------------------------------ | -------------------------------------- |
| takes `design`      | yes                            | **no**                                 |
| `region`            | optional                       | **required** — `null` is refused       |
| `page`              | optional, defaults to your tab | **required** — it never reads your tab |
| makes a pairing     | yes                            | no, reads one back                     |
| compares pixels     | no                             | yes                                    |
| can answer `broken` | **no**                         | yes                                    |

`design_check` finds the design through the **last `design_get` for that route**. Check a region after
a `design_get` on a different design of the same route and it reads back the wrong pairing: measured
here, a check on region `2652:2628` answered `not-yet` with zero readings and
`pixels.unread: "the region under check is not paired to a node this page renders"`, and the same
check after a `design_get` on `2652:2628` answered `broken` with 27 departures and 40 readings. So:
`design_get` the design you mean, then `design_check`, in that order, every time.

## A region that pairs to nothing

This is the normal state of a page you have not built yet, and it is not a dead end. Do not call
`design_get` again and do not read this plugin's source — neither adds a fact.

1. `unpaired` lists the design nodes with no page counterpart, as bare refs: `{model: 'fom', key}`.
   No name, no box.
2. Turn each key into something you can build from:

   ```
   design_query({from: 'observations', route: '<route>',
                 where: 'model == "fom" && key == "2594:13070"'})
   ```

   which answers `name`, `parentKey`, the box in `boxX/boxY/boxW/boxH`, `text` and `unitKey`. Measured:
   `2594:13070` → `Line 15`, box `520, 370, 0, 160` — a hairline rule, which is why nothing on the page
   matched it.

3. Build from what the project already has, not from new components:

   ```
   design_components({limit: 30})
   design_components({show: 'Badge'})
   ```

   `obtain` tells you where a genuinely missing component goes. Measured on a shadcn project:
   `obtain.state: 'established'`, `shared.destination: 'src/components/ui'`, with the
   `components.json` evidence it read that from.

Two things about `design_components` worth knowing before you read its list: the `kit` tier is listed
**before** the `app` tier, so a small `limit` returns `react` and `lucide-react` imports and cuts the
project's own components off the end. And when the catalogue cannot tie components to routes it says
so in `seeds` — measured, `mode: 'uniform'`, `unseeded: "the routes this project states name no
component this catalog knows"` — and then `role` is `null` on every row, so the list makes no
page/part split and its order is near-flat. Use `show: '<Name>'` rather than trusting the top of the
list.

## What each absence means

Yours to act on:

| field                | what it says                                                                                                                                          |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `unpaired`           | design nodes with no page partner. Build them, or find why the match failed.                                                                          |
| `hints`              | what the design states and the page does not honour. Only ever emitted for a design node the pairing already paired, and only where the page departs. |
| `departures` (check) | the hints the check answered violated. The field to count a page's faults in; it empties when the page matches.                                       |

Statements about the instrument, not about your page:

| field                     | what it says                                                                                                                                                                                                                                                                                                                                 |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `unreached`               | a design source could not be reached at all. Measured: `"the design at OeGlUQ32uOTCQS1uxqMzTL/2547:18347: Figma answered 429: Rate limit exceeded could not be reached"`. A frame that does not arrive is named here — it is not silently dropped.                                                                                           |
| `unread`                  | the design source answered and does not carry a fact. Measured: `facts: ['tokens'], how: 'uncarried'`, because Figma refused `/v1/files/:key/variables/local` with a 403 missing-scope error, so every bound variable in the design is unnamed. An empty `unread` means it carried everything — silence and agreement are different answers. |
| `unserved`                | a width no measurement came back for.                                                                                                                                                                                                                                                                                                        |
| `pending`                 | page nodes still outstanding. One entry is enough to make `finished` false.                                                                                                                                                                                                                                                                  |
| `intervals[].unevaluable` | the design states nothing at that width.                                                                                                                                                                                                                                                                                                     |
| `unexpressible`           | carried nothing in any call made while writing this, so it is not described here. Read its own entries if you get any.                                                                                                                                                                                                                       |

The width one is the trap. A single desktop frame is evidence **only at the width it was drawn at**.
Measured on a 1440 frame: 88 hints at 1440, and at 362, 435, 585, 844, 1034 and 1182 zero hints and
one `unevaluable` each, reading _"states no reflow rule anywhere, so the design is evidence at the
1440px it was drawn at and states nothing at 362px… where a design is responsive it says so in a
second frame a re-layout cannot read"_. Pass both frames in the `design` array; each governs from its
own width up to just under the next.

## When you are finished

Two independent things, and neither one alone says the answer is whole.

`verdict` is one of `not-yet`, `unsettled`, `broken`, `done`:

- `not-yet` — nothing was read, or nothing paired.
- `broken` — something the design states is violated. Only `design_check` can say this; `design_get`
  reports no deltas, so its verdict never reaches `broken`.
- `unsettled` — something is unrendered, or a pair is still `tentative` rather than `matched`.
- `done` — every pair matched, nothing unrendered, nothing violated.

`finished` says only that this call completed the work it started. It is **not** a completeness claim:
measured, a `design_get` against a design the page does not implement answered `finished: true` with
52 entries in `unpaired`.

You are done on a region when `design_check` answers `done`, `departures` is empty, and `unpaired` is
empty. `unexplained` beside them is the pixel pass's own finding — a region that differs with nothing
in the vocabulary to account for it — and it carries no verdict, so it never closes or blocks a
region on its own.

## Querying without drowning

`design_query` reads the store. Three things will otherwise cost you a context window:

- **Rows span every revision.** `/about-us` answered 860 edge rows, and three observation keys
  answered 12 rows — four revisions of three nodes. Pass `revision`, or `sort` and `limit`.
- **`from: 'tokens'` measures the live page** rather than reading the store, so it is the one `from`
  that can time out, and it multiplies by width: 15,386 rows on one page, six near-identical rows per
  element and property. Always pass `where`. `width` does **not** narrow it — that argument is for
  `observations` (measured: 14 rows with and without `width: 1440`).
- **`where` is CEL and has no string helpers on these columns.** `startsWith(token, "--fore")` fails
  with `found no matching overload for 'startsWith(dyn, string)'`. Use `where` for equality and `grep`
  for substring.

A row that does not carry a column is not matched by a predicate that reads it, so a `where` over a
nullable column answers the rows that carry it and says nothing about the rest. Rows the predicate
could not be evaluated against are counted in `unevaluable` and never dropped — only an answer whose
`unevaluable` is empty establishes its own `total`.

`from: 'edges'` is where a failed match explains itself: `state` is `matched`, `tentative`, `orphan`
or `lost`, with `confidence`, `margin` and `refusedTests` naming which band test refused the pair the
assignment chose. `from: 'ballots'` holds the candidates the solve considered and `from: 'culled'` the
ones dropped before it ever scored them — a design node with neither was never measured at all.

## Red flags

- Calling `design_get` more than twice on one region. It is idempotent on an unchanged page; a second
  call reads the same pairing back. If the first answer was empty, the next call is `design_query`, not
  another `design_get`.
- Reading this plugin's source to find out what a field means. The answer carries its reason in words;
  read `unreached`, `unread` and `intervals[].unevaluable` before concluding anything is missing.
- Treating zero `hints` as "the design states nothing". A hint is emitted only for an already-paired
  node and only on a departure, so zero hints on an unbuilt page means nothing paired. Read `unpaired`.
- Checking a region before `design_get` has ever run for that route. It comes back unpaired.
- `design_check` with `page` left out. It never reads your tab and fails with
  `"the call named no page and came from no tab"`.
