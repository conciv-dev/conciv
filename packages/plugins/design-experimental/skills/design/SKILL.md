---
name: Design
description: Build a page from a Figma design, or check one against the design it was built from, with design_get, design_check, design_query and design_components. Load it before your first design_get call. It gives the first call and its arguments, how to act on a region that pairs to nothing, and when a region is done.
---

# Working from a design

These tools pair a Figma region to a page by matching. Nothing is anchored by construction, so zero
hints on a page you have not built means nothing paired — never that the design states nothing.

## Call this first, always

```
design_get({design: '<the figma url>', page: null, region: null, document: null})
```

- `design` takes one URL or an array of them; its `node-id` is the region. Both nulls work: the page
  is the tab you called from, the region is the node the URL names.
- Pass every responsive frame in one array. A frame is evidence only at the width it was drawn at, so
  a lone desktop frame states nothing at phone widths and says so in `intervals[].unevaluable`.
- Read the answer in this order: `unreached` and `unread` (did the design arrive at all), `unpaired`
  (what has no counterpart), `hints` (what the page does not honour), `places` (where in your source).

## Which am I doing

`design_get` reads a design and makes the pairing. `design_check` reads that pairing back and compares
pixels: it takes no `design`, requires both `region` and `page`, and finds the design through the last
`design_get` for that route. So call `design_get` on the design you mean, then `design_check`, in that
order. Only `design_check` can answer `broken`.

## A region that pairs to nothing

The normal state of a page you have not built yet. Do not call `design_get` again, and do not read this
plugin's source: neither adds a fact.

1. `unpaired` lists design nodes as bare refs, `{model: 'fom', key}`.
2. `design_query({from: 'observations', route: '<route>', where: 'model == "fom" && key == "<key>"'})`
   gives each one its layer name, parent, box and text — enough to build it.
3. `design_components({limit: 30})` before writing any component, `design_components({show: '<Name>'})`
   for one in full. `obtain` says where a genuinely missing component belongs. The `kit` tier lists
   before the `app` tier, so a small `limit` hides the project's own components.

## When you are finished

A region is done when `design_check` answers `done`, `departures` is empty and `unpaired` is empty.
`verdict` is `not-yet` (nothing read, or nothing paired), `broken` (something stated is violated),
`unsettled` (something unrendered, or a pair still tentative) or `done`. `finished` is a separate and
much weaker claim — only that the call completed the work it started; a get against a design the page
does not implement answers `finished: true` with every node unpaired.

## Red flags

- A second `design_get` on one region. It is idempotent on an unchanged page; after an empty answer the
  next call is `design_query`, not another `design_get`.
- Reading this plugin's source to learn what a field means. Every absence carries its reason in words.
- Treating zero `hints` as a design that states nothing. Read `unpaired`.
- `design_check` with `page` left out, or before any `design_get` has run for that route.

## Reference, beside this file

Read one when you have the thing in hand, never before:

- `references/absences.md` — what `unpaired`, `hints`, `departures`, `unread`, `unreached`, `unserved`,
  `pending` and `unevaluable` each mean, and which are yours to act on rather than facts about the
  instrument.
- `references/querying.md` — `design_query` without drowning: revisions, the live-page `tokens` source,
  and what `where` can and cannot express.
