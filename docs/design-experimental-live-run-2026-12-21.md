# Live run against a real design — 2026-12-21

A record of running the design plugin against the real Figma mobile pricing design
(`YEMLsU38sLNpNXfJbUQmmj`, node `1:8`) and the real `/pricing` page of `apps/examples/shadcn-start`.
No product code was changed. Every number below is from a live call; nothing here is replayed.

## How it was run

- Fresh `pnpm install` in this worktree, then a build of `@conciv/plugin-design-experimental`, `@conciv/app`,
  `@internal/plugin-page`, `@conciv/plugin-tanstack`, `@conciv/plugin-viewport`, `@conciv/cli`, `@conciv/it`.
- `vite dev --port 3012` for `apps/examples/shadcn-start`, with the config the example ships, which passes
  `{figmaDesktopServer: true}`. A Chromium page on `http://localhost:3012/pricing` was authorized with the
  code the engine printed, and every tool was called through the conciv sandbox in that tab.
- The plugin loaded: `design registered the strategies every slot can be swapped for`.
- Figma desktop was running and its Dev Mode MCP server answered on `127.0.0.1:3845`. The file was not the
  one open in front of the user, which is what makes `get_design_context` slow rather than instant.
- A second server was then started on port 3013 from a scratch config identical but for
  `{figmaDesktopServer: false}`, to see the same four tools on the REST door. That scratch config has been
  deleted; it was never committed.

## Run A — the door the example ships (`figmaDesktopServer: true`)

### `design_get`

7.52s wall. The run row says `designMs: 6028`, `measureMs: 1362`, `pairMs: 41`, `totalMs: 7431`,
`widthProbes: 64`, `pairsMatched: 83`, `pairsTentative: 29`, `pairsLost: 0`.

The answer carried **no findings at all**:

```
"hints": [], "places": [], "pins": 0, "unpaired": [], "complete": false, "pending": [],
"regions": [{"region": {"model": "fom", "key": "1:8"}, "verdict": "unsettled"}],
"unread": {"facts": ["text", "fills", "autoLayout"],
           "reason": "get_design_context did not answer, so the design was read from get_metadata and get_variable_defs alone"}
```

The engine log, same call:

```
warn  the Figma desktop server sent no design context, the design carries structure only
info  a design was read from the Figma desktop server
      nodes: 77, withoutStyles: 77, textWithoutContent: 16
warn  design could not read the page at every width it asked for
warn  design could not evaluate every node of the design at the widths the page was read at
```

`unserved` was one entry, on every call of the session:

```
{"width": 768, "instead": 1680,
 "reason": "the page changed structure more often than this call had probes left to pin, so the rest is unestablished"}
```

Nine of the ten intervals were declared unevaluable with this reason:

```
"Pricing / 390 states no auto-layout anywhere, so the design is evidence at the 390px it was drawn at
 and states nothing at 370px"
```

That sentence is false. The same node read over the REST API is
`"layoutMode": "VERTICAL"` with `fills` and auto-layout on its children. The plugin had not read
auto-layout — it says so itself in `unread.facts` — and then stated its absence as a fact.

### `design_check` on region `1:8`

7.85s. `hints: []`, `honoured: []`, `verdict: unsettled`. The image pass ran, kept both pictures, and
refused to compare them:

```
"pixels": {"page": "0430cb59…", "design": "4212c188…", "differences": [], "unattributed": [],
           "unread": [{"level": "shot", "at": {"model": "dom", "key": "/S0QHjA"},
                       "reason": "the page is 1680 by 1279 pixels and the design 210 by 1024"}]}
```

The design frame is 390 by 1907. The 210 by 1024 picture is what the desktop server's `get_screenshot`
returned — the frame scaled down to a 1024px ceiling — and it was stored as the design picture at scale 1.

### `design_query`

All four shapes answered, and fast: `runs` 6ms, `edges` 6ms, `observations` 7ms, `assets` 3ms,
`assets` with `sweep: 'plan'` 3ms.

- `runs`: one row, the numbers quoted above. `deltasReported`, `deltasHonoured`, `deltasViolated`,
  `deltasAdvisory`, `scoredPins`, `scoredUnpaired` all `0`.
- `edges`: 535 rows — `fom-dom` 112, `dom-cssom` 97, `com-dom` 97, `com-src` 97, `fom-src` 77,
  `fom-com` 34, `dom-dom` 21. By state: `matched` 420, `tentative` 39, `orphan` 76. Seventy-six of the
  77 `fom-src` edges are orphans; the one that matched is
  `1:9 → src/routes/pricing.tsx:95:7` with `confidence: 1`.
- `observations`: 397 rows.
- `assets`: two rows, `page` 1680×1279 / 143619 bytes and `design` 210×1024 / 32982 bytes, neither
  `reclaimed`. Both carry `file`, `node`, `render` and `scale` null — they are filed by run, region and role.
- The sweep took nothing: `{"took": [], "bytes": 0, "held": 176601, "kept": 2, "stopped": "under the ceiling"}`.

### `design_components`

6ms, 16 components, 7 `kit` and 9 `app`.

```
"unresolved": [{"specifier": "@/components/ui/badge", "file": "src/routes/pricing.tsx",
                "reason": "@/components/ui/badge names neither a package nor a path, …"}, … four in all]
"seeds": {"mode": "uniform", "source": null, "routes": [],
          "unseeded": "the routes this project states name no component this catalog knows"}
```

Every component came back with the same rank: `{"score": 0.0625, "usedBy": 0, "routes": null}` — 1/16,
sixteen times — and `role: null` for all of them.

### A repeat `design_get`

6.71s. The log says `design read a settled target instead of pairing it`, and no new run row was written:
the stored pairing was read back as designed. The Figma door was paid again all the same.

## Run B — the same page and design on the REST door

This is the same code, the same page, the same Figma node; only the door changed.

- `design_get`: 5.54s, **211 hints**, 97 `places`, `unread: null`, `unpaired: 50`, verdict `unsettled`.
  Hint kinds: `flow` 58, `escape` 50, `pad` 31, `fill` 27, `painted-by` 25, `gap` 18, `paint` 1, `align` 1.
- Its run row (revision 2): `designMs: 4157`, `measureMs: 1155`, `pairMs: 74`, `totalMs: 5386`,
  `pairsMatched: 76`, `pairsTentative: 59`, `pairsLost: 50`, and after the check
  `deltasReported: 2043`, `deltasHonoured: 536`, `deltasViolated: 865`, `deltasAdvisory: 642`,
  `scoredUnpaired: 50`.
- `design_check` on `1:8`: 4.02s, verdict `broken`, 88 deviations (`escape` 46, `pad` 22, `gap` 18,
  `paint` 1, `align` 1), 45 honoured, and the image pass refused again:
  `"the page is 1152 by 877 pixels and the design 390 by 1907"`.
- `design_check` on `1:15` (one card): 7.30s, verdict `broken`, 5 hints, 1 honoured, 5 unpaired, image pass
  refused: `"the page is 350 by 96 pixels and the design 292 by 94"`.
- `design_check` on `9:999`, a node that does not exist: verdict `not-yet`, no error, and ten intervals of
  `unevaluable` reasons about other nodes (`Headline`, `Blurb`, `icon/check`).
- `design_components`: identical catalog, identical uniform ranks, same four unresolved specifiers.
- The shot cache works: `design held no picture of this design node and asks Figma for one` appears twice,
  once per distinct region, and the repeat check of `1:8` fetched nothing.
- The sweep again took nothing: `{"took": [], "bytes": 0, "held": 366990, "kept": 4}`.

## What is plainly broken live and was green on the corpus

1. **The door the example ships yields nothing, because it is given five seconds.** With
   `figmaDesktopServer: true` the plugin bounds `get_design_context` to `OPTIONAL_DEADLINE = '5 seconds'`
   (`src/figma/mcp-server.ts:16,97`), where every other call gets 30. The same call, made by hand against the
   same running Figma on the same node, **did answer** — after about two minutes of keepalives — with the
   full design context, starting:

   ```
   <div className="bg-white content-stretch flex flex-col gap-[48px] items-start px-[24px] py-[80px]"
        data-node-id="1:8" data-name="Pricing / 390">
   ```

   That is the auto-layout, padding and gap the run then declared absent. So the door is not dead, it is slow
   on a file the desktop app has not already opened, and three plugin calls spread over six minutes each gave
   up at five seconds. Result: 0 hints where the REST door gives 211, on the same design and page. The README
   promises "the REST API answers whenever it cannot"; live it does not — the fallback in
   `mcp-design-source.ts` is only the store, which on a first run is empty. `FIGMA_API_KEY` was set and REST
   had every fact the call needed.

2. **A reader that lies.** `designAtIntervals` (`src/check/at-intervals.ts:31`) calls `statesAutoLayout` on a
   tree whose `unread.facts` include `autoLayout`, and reports "states no auto-layout anywhere" as evidence.
   It then threw away nine of ten intervals on that basis. Unread must not read as absent.
3. **The image pass never compares anything.** Three attempts, three refusals, because the page is shot at
   the live window width (1680, then 1152, then 350) and the design at its own (390, 292). Nothing sets the
   page to the design's width before the shot, so `differences` is structurally always `[]` on a mobile
   design. The desktop door makes it worse by handing back a 210×1024 picture of a 390×1907 frame.
4. **The component catalog cannot read this project's imports.** All four `@/components/ui/*` specifiers are
   reported unresolved, while `server_resolve({spec: '@/components/ui/badge'})` on the same dev server answers
   `…/src/components/ui/badge.tsx`. The same components are then listed twice — once as `app` tier by their
   real path, once as an unresolved specifier — and the import line offered,
   `import {Badge} from 'src/components/ui/badge.tsx'`, is not an import this project can use.
5. **The ranking is vacuous live.** Sixteen components, sixteen identical scores of 1/16, `usedBy: 0`
   everywhere, `routes: null`, `role: null`, `seeds.unseeded: "the routes this project states name no
   component this catalog knows"` — while `tanstack_route_manifest` lists `/`, `/index.tsx` and
   `/pricing.tsx`, and `pricing.tsx` is the very file the catalog read components from.
6. **`complete: false` with `pending: []`** on every call of both runs. The schema only forbids the other
   direction, so a reader is told the answer is incomplete and given nothing to wait for.
7. **No span reaches the log.** `design.get`, `design.check`, `design.hints`, `design.deltas`,
   `design.measure`, `design.picture`, `design.catalog` and `design.query` exist as `Effect.withSpan`, and
   none of them produced a line at `logLevel: debug`; `design.settle`, `design.pixels` and the sweep have no
   span at all. Phase timings are only readable afterwards from the `runs` row.
8. Smaller ones, each seen live: `unpaired` repeats keys (`1:102`, `1:102`, `1:103`, `1:103`); the capture
   log line reports `bytes: 0` while the asset row for the same picture says `115024`; `design_check` on a
   region that does not exist answers `not-yet` rather than saying there is no such node; a `where` predicate
   can never match a row whose column is null, so the gaps are exactly what cannot be queried.
9. **Tooling, not the plugin:** two engines on the same project root claim one tab id. With servers on 3012
   and 3013 the hub listed the 3013 page twice and refused every call with "tab … is open on two conciv
   engines … ask the user to close one of the browser tabs"; closing the 3012 page did not clear it, only
   stopping the 3012 engine did.

## Do the findings read usefully?

On the REST door, mostly yes, with two gaps.

- The `escape` hints are the best thing here, and they are actionable at the node:
  `"the design states #252525 for color, and the project names no color token within 1 delta E of it"`,
  attached to `{"model": "fom", "key": "1:17"}` and the dom node that renders it.
- `gap` names the token to write — `{"amount": {"token": "gap-x-4", "as": "gap-x-4"}, "axis": "row"}` — at the
  right node.
- `places` are at the right node and carry file and line: `src/routes/pricing.tsx:94:5`,
  `src/components/ui/card.tsx:6:5`. Nineteen of 97 also name a component (`Badge`, `Card`), with its
  relation and confidence, so a reader knows which component to open. The other 78 name only an element.
- Two shapes tell a reader nothing to change. A `pad` hint came back
  `{"top": null, "right": "none", "bottom": null, "left": "none"}` — "none" and "unread" sit side by side with
  no way to tell them apart. And every component named inside a place repeats the vacuous
  `{"score": 0.0625, "usedBy": 0, "routes": null}`.
- Only 8 of the 18 hint kinds emitted on a real design. On a page that is nothing but text and cards there
  was no `text` and no type hint at all, and `escape` — the tier that fires when no token names the value —
  was the second most common kind, 50 of 211.

On the shipped door, there is nothing to read.
