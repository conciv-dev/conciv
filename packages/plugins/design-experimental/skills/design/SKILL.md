---
name: Design
description: Build a page from a Figma design, or check one against the design it was built from, with external_design_get, external_design_check, external_design_query and external_design_components. Load it before your first external_design_get call. It gives the first call and its arguments, how to act on a region that pairs to nothing, and when a region is done.
metadata:
  conciv/autoinvoke: true
---

# Working from a design

These tools pair a Figma region to a page by matching. Nothing is anchored by construction, so zero
hints on a page you have not built means nothing paired — never that the design states nothing.

## Call this first, always

Every design tool is a Code Mode capability, so you call it as an `external_design_*` function inside a
Code Mode program and never as a tool of its own. There is no `design_get` to call.

```ts
const got = await external_design_get({design: '<the figma url>', page: null, region: null, document: null})
return {accounted: got.accounted.length, unpaired: got.unpaired.length, unread: got.unread}
```

- `design` takes one URL or an array of them; its `node-id` is the region. Both nulls work **in this
  call**: `external_design_get` defaults the page to the tab you called from and the region to the node
  the URL names. `external_design_query` defaults its page the same way. `external_design_check` does
  **not** — see below, and do not carry this line over to it.
- Pass every responsive frame in one array. A frame is evidence only at the width it was drawn at, so
  a lone desktop frame states nothing at phone widths and says so in `intervals[].unevaluable`.
- Read the answer in this order: `unreached` and `unread` (did the design arrive at all), `accounted`
  (what the page owes), `hints` (what the page does not honour), `places` (where in your source).

## Which am I doing

`external_design_get` reads a design and makes the pairing. `external_design_check` reads that pairing
back and compares pixels: it takes no `design`, and it finds the design through the last
`external_design_get` for that route. So call `external_design_get` on the design you mean, then
`external_design_check`, in that order. Only `external_design_check` can answer `broken`.

**`external_design_check` never reads the calling tab.** Both `region` and `page` are required, and
`page: null` always fails with _"the call named no page and came from no tab"_ — the schema types
`page` as nullable, and the runtime refuses the null anyway. Name the tab yourself:

```ts
const {callerTabId} = await external_browser_tabs_list({})
const checked = await external_design_check({
  page: {tab: callerTabId, route: '/about-us'},
  region: {model: 'fom', key: '<the design node>'},
})
return {verdict: checked.verdict, departures: checked.departures.length}
```

## A region that pairs to nothing

The normal state of a page you have not built yet. Do not read this plugin's source: it adds no fact
the answer does not already carry.

1. `accounted` is the inventory of what the page owes. It is read off the design alone, so it answers
   on an empty page. One row per design node that is an accounting unit or holds one, naming the `key`
   to pass back as `region`, the `parent`, the layer `name`, the `role` (`text`, `graphic`, `surface`
   or `group`), `units` — those at or under it, so the root row carries the total — and `state`.
2. Build the `unmatched` rows: of the four states (`on-page`, `covered`, `unmatched`, `unchecked`) that
   is the only one that is work. Measured, a row reads
   `{key: '2594:13070', name: 'Line 15', role: 'graphic', units: 1, state: 'unmatched'}` — a hairline
   rule, which is why nothing on the page matched it.
3. `external_design_components({limit: 30})` before writing any component, `external_design_components({show: '<Name>'})`
   for one in full. `obtain` says where a genuinely missing component belongs. The `kit` tier lists
   before the `app` tier, so a small `limit` hides the project's own components.

If `accounted` is empty, read `served` before believing the page owes nothing: a design answered from
an old stored read can carry no rows at all — measured, `designSource: 'unknown'` at 58 hours old, zero
rows beside 60 in `unpaired`. Fall back to `unpaired`, whose keys `accounted` otherwise matches exactly,
and to `references/querying.md` for turning those bare refs into something you can build.

## When you are finished

A region is done when `external_design_check` answers `done`, `departures` is empty and `unpaired` is empty.
`verdict` is `not-yet` (nothing read, or nothing paired), `broken` (something stated is violated),
`unsettled` (something unrendered, or a pair still tentative) or `done`. `finished` is a separate and
much weaker claim — only that the call completed the work it started; a get against a design the page
does not implement answers `finished: true` with every node unpaired.

## Red flags

- Repeating `external_design_get` without having touched the page. It pairs again when the page's own tree has
  changed and otherwise reads the stored pairing back, so calling it after you edit is right and
  calling it twice over on an unchanged page buys nothing: after an empty answer, build something.
- Reading this plugin's source to learn what a field means. Every absence carries its reason in words.
- Treating zero `hints` as a design that states nothing. Read `unpaired`.
- `external_design_check` before any `external_design_get` has run for that route, or with `page` left
  out — it is required there, however the first-call example reads.

## Reference, beside this file

Read one when you have the thing in hand, never before:

- `references/absences.md` — the four `accounted` states, and what `unpaired`, `hints`, `departures`,
  `unread`, `unreached`, `unserved`, `pending` and `unevaluable` each mean, and which are yours to act
  on rather than facts about the instrument.
- `references/querying.md` — `external_design_query` without drowning: revisions, the live-page `tokens` source,
  and what `where` can and cannot express.
