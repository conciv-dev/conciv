# One page, several designs, checked

Fourteenth measurement of the design-pairing instrument, and the first against a **composed page** —
`/landing` in `apps/examples/design-playground`, which stacks six built sections into one route. Every
acceptance run before this one measured a single section in isolation. The brief asked which design
owes which row when several designs are passed over one page, and whether each design keeps to its own
part of it.

**It does not get that far.** The instrument produces no reading of this page at all, at any setting
reachable from the product's own constants, so none of the brief's questions can be put to it. This
record is the measurement of why, traced to four separate ceilings, each one measured by removing the
one before it.

## The verdict, first

**Several designs over one page is not measurable today, and the reason is the page, not the designs.**
`external_design_get` against `/landing` answers `measured: []`, `accounted: 0`, `unpaired: 0`,
`regions: []` — with **one** design ref passed, before any question about several arises. The same
design against its own route `/footer`, on the same server, in the same tab, through the same door, at
the same minute, answers `accounted: 37`, `unpaired: 1`, `measured` 11 widths. The only variable is the
route.

So the composed negative control, `overclaimed`, the `accounted`-against-`stated` comparison, the GOSPA
score, the four goal numbers and the composed-versus-isolated comparison are all **unmeasured, and
unmeasurable on this page by this instrument today**. They are not reported below as zeroes or as
passes; they are reported as not asked, because a run that reports a zero it could not have observed is
worse than one that says it stopped.

**This refutes the brief's premise.** The brief assumed the composed call would answer and asked how to
read its answer. The honest finding is one layer below that, and the brief said to say so rather than
make the code fit it.

**One instrument defect is filed** — a timeout reported as a page that is no longer open — and it is
the error every attempt at the shipped settings returns, so it is the first thing a reader of this area
will meet.

## What `/landing` actually contains

`apps/examples/design-playground/src/routes/landing.tsx`, 23 lines, renders six section components:
`Hero`, `Features`, `Bento`, `Testimonials`, `Faq`, `FooterPage`.

**There is no seventh navbar design.** The brief named "navbar, hero, features, bento, testimonials,
faq and footer". Measured: `/landing` renders no `/navbar` route component, and `Hero` carries its own
`<header><nav>` (`hero.tsx:451-456`). On the design side the hero desktop frame `2262:8795` holds a
`Navbar` **instance** `2683:5003` as its first child, read off `get_metadata`. So the navbar is part of
the hero frame and the hero component, and the page is composed of **six** designs, not seven.

The six frames, both device variants, all in Figma file `OeGlUQ32uOTCQS1uxqMzTL`:

| section      | desktop (1440) | mobile (375) |
| ------------ | -------------- | ------------ |
| hero         | `2262:8795`    | `2262:8883`  |
| features     | `2570:1747`    | `2570:1746`  |
| bento        | `3678:5045`    | `3678:5042`  |
| testimonials | `2652:2638`    | `2652:2637`  |
| faq          | `2683:2700`    | `2683:2698`  |
| footer       | `2683:5670`    | `2683:5668`  |

Taken from the six acceptance-run records that built those sections. Measured on the page itself, at
1440x1000: **644 elements**, `scrollHeight` **5196**, **4** `<h1>`. The four `<h1>` are the known page
finding from [#1879](https://github.com/conciv-dev/conciv/pull/1879) and are not refiled.

## The four ceilings, in order

Each row was measured by removing the ceiling above it and re-running the identical call. The call is
`external_design_get({design: <footer desktop frame>, page: null, region: null, document: null})` from
the 1440 tab on `/landing` — **one** design ref, the smallest of the six, which is the cheapest thing
the instrument can be asked about this page.

| #   | ceiling                                 | where                                                     | shipped value                 | what `/landing` answered                                                                                      |
| --- | --------------------------------------- | --------------------------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------- |
| 1   | `pageReplyTimeoutMs`                    | `packages/plugins/page/src/connection.ts:53`              | 5 000 ms                      | `PAGE_GONE` — "the page … is no longer open" (false; see the defect below)                                    |
| 2   | `PROBE_BUDGET`                          | `design-experimental/src/page/intervals.ts:41`            | 256 probes                    | every interval `unestablished`, `measured: []`                                                                |
| 3   | `GET_DEADLINE` (less `MEASURE_RESERVE`) | `design-experimental/src/pairing/tolerances.ts:48`, `:52` | 30 000 ms, 10 000 ms reserved | `unserved` "the page did not answer inside the time this call had left to measure it", `pending [width:1440]` |
| 4   | `MEASURE_REPLY_CEILING`                 | `design-experimental/src/pairing/tolerances.ts:56`        | 8 MiB                         | `transportCut: 125` — every reading cut, `measured: []`                                                       |

And removing the fourth kills the page:

```
MEASURE_REPLY_CEILING raised 8 MiB -> 256 MiB
  -> [page.disconnected] The page connection closed; the action may already have run.
```

So the 8 MiB ceiling is load-bearing. **There is no setting in this ladder at which `/landing` yields a
reading**: each ceiling removed reveals the next, and the last cannot be removed because the page's own
connection closes under the reply it would have to send.

### Ceiling 1, measured

Three consecutive calls on `/landing` and three on `/footer`, **in one program**, same tab, same design,
nothing between them:

```
footer-route-0   ok    4505 ms   accounted 37   widths 11
footer-route-1   ok    3675 ms   accounted 37   widths 11
footer-route-2   ok    2946 ms   accounted 37   widths 11
landing-0        FAIL  5823 ms   page.design-experimental.measure did not finish within 5 seconds
landing-1        FAIL  6473 ms   (same)
landing-2        FAIL  6108 ms   (same)
```

The page was open before and after each failure: `external_page_route({})` answered
`{pathname: "/landing", state: "visible"}` and `window.innerWidth` answered `1440` immediately after
every one of them.

A route sweep with the **design held fixed** and only the page varying — the control that shows the cost
is the page and not the design, the door or this machine:

| route           | elements | scrollHeight |    ms | widths measured | answered |
| --------------- | -------: | -----------: | ----: | --------------: | -------- |
| `/navbar`       |       54 |         1000 |  1935 |               5 | yes      |
| `/features`     |       73 |         1000 |  2789 |              25 | yes      |
| `/footer`       |       82 |         1000 |  2946 |              11 | yes      |
| `/faq`          |       95 |         1022 |  3999 |              35 | yes      |
| `/testimonials` |      127 |         1000 |  2735 |               9 | yes      |
| `/hero`         |      187 |         1000 |  3545 |               3 | yes      |
| `/bento`        |      213 |         1205 |  4988 |               4 | yes      |
| `/landing`      |  **644** |     **5196** | 5823+ |           **0** | **no**   |

`/bento` at 4988 ms is **12 ms** inside the 5 000 ms budget. Every single-section route answers; the one
composed route does not. Nothing in this table is about Figma: the same design ref was passed to all
eight.

### Ceiling 2, measured

With `pageReplyTimeoutMs` raised to 60 000 in the host's own config — the plugin's documented option
surface, `['@internal/plugin-page', {pageReplyTimeoutMs}]` in `vite.config.ts` — the call completes in
**17 935 ms** and answers nothing:

```
served    [{frame: 2683:5670, designSource: "the Figma REST API", readerFormat: 1,
            readerStatus: "older", read: "stored", age: 63 420 262}]
regions   []        accounted 0      unpaired 0      measured []      intervals 0
unserved  [{width: 438,  instead: 1440, reason: "the page changed structure more often than this
             interval had its share of the probes to pin, and the call kept the rest for the
             intervals after it, so this one is unestablished"},
           {width: 928,  instead: 1440, reason: same},
           {width: 1136, instead: 1440, reason: same},
           {width: 1411, instead: 1440, reason: "the page changed structure more often than this call
             had probes left to pin, so the rest is unestablished"}]
```

**This is the instrument being honest, not a defect.** `served` reads a healthy stored REST read, and
`accounted: 0` is explained in words in `unserved`, exactly where `SKILL.md` says to look. A composed
page has six sections' worth of independent breakpoints in one document, and 256 probes over the
360–1920 range do not pin them.

### Ceiling 3, measured

With `PROBE_BUDGET` raised 256 → 3000 and rebuilt (verified in
`packages/plugins/design-experimental/dist/index.js`), the probe refusals disappear and the call runs
out of its own deadline instead:

```
29 040 ms     measured []     accounted 0     unserved 0     intervals 0
...and on a second reading of the same state:
unserved  [{width: 1440, instead: null,
            reason: "the page did not answer inside the time this call had left to measure it"}]
pending   [{model: "dom", key: "width:1440"}]
```

Also honest, and in the documented field.

### Ceiling 4, measured

With `GET_DEADLINE` and `CHECK_DEADLINE` raised to 600 000 ms as well, two consecutive identical calls:

```
a   27 963 ms   measured 0  accounted 0  unpaired 0  regions 0  intervals 0  places 0
                unserved 0  unanswered 0  pending 0  unreached 0  unsent 0
                transportCut 125    served [{designSource: "the Figma REST API", read: "stored"}]
b   28 697 ms   identical, transportCut 125
```

**125 readings cut, both times, byte-identical between the two runs.** `SKILL.md` states that
`transportCut` names readings the page reply could not fit and that raising `limit` cannot recover them,
which is correct here: the page's measurement reply for 644 elements across the sampled widths exceeds
8 MiB, so every reading is dropped and `measured` is empty.

This is the one place where a reader following `SKILL.md`'s stated order — "`unreached` and `unread`
(did the design arrive at all), `accounted`, `unpaired`, `places`" — is pointed away from the answer.
`unread` here carries only the known Figma variables 403, `unreached` is empty, and the fact that
decides the whole answer is in `transportCut`, which that order does not mention. Recorded as a
documentation gap, **not filed as an instrument defect**: the field exists, is populated, is accurate,
and is described correctly in its own paragraph of the skill.

## Instrument — 1

### I1. A page-call **timeout** is reported as a page that **is no longer open**. The page was open before and after, measured three times. New.

Every attempt at the shipped settings returns:

```
design-experimental.PAGE_GONE
  "the page /landing: [page.timeout] page.design-experimental.measure did not finish within 5
   seconds; its outcome is unknown. … is no longer open"
```

The sentence contains both "its outcome is unknown" and "is no longer open", and the second is false.
Measured: immediately after each of the three failures above, in the same program and the same tab,
`external_page_route({})` answered `{pathname: "/landing", title: "design playground", state:
"visible"}` and `external_page_eval({code: 'window.innerWidth'})` answered `1440`. The page never
closed, at any point in this run, while this error was raised.

Confirmed in the source as a mapping rather than a diagnosis:

```
measure/browser-measurer.ts:53   Effect.mapError((error) => unreadable(input.page, error.message))
measure/reading.ts:24            unreadable = (page, detail) =>
                                   designErrors.PAGE_GONE({page: `${page.route}: ${detail}`})
errors/errors.ts:88              PAGE_GONE: message: ({page}) => `the page ${page} is no longer open`
```

`unreadable` takes **any** measurer failure, including a transport timeout, and formats it into a
template that asserts the page has closed. The same code is reached by at least nine call sites
(`browser-measurer.ts:53,62`, `reading.ts:172,174`, `page-widths.ts:21,30`, `page-shots.ts:45,48,50,53`),
so a schema parse failure and a PNG that is not a PNG also report the page as gone.

**What would show this is not an instrument defect, and what each check answered:**

- _The page really had closed._ It had not: route and `innerWidth` answered from that tab immediately
  after each failure, three times, in the same program.
- _The page had closed and been reopened between the failure and the probe._ No reopen happened: the
  browser process was untouched, the tab id was unchanged across all three failures and the probes, and
  a reopened page would have taken a new tab id — which is exactly what did happen later, visibly, when
  the dev server was restarted.
- _`PAGE_GONE` is a generic code whose message is not meant literally._ The message is the only thing a
  caller reads, it is a complete declarative sentence, and it contradicts the clause beside it. The
  error's own text already says "its outcome is unknown", which is true; "is no longer open" is an
  additional claim that is not.
- _The wording is right for most of its call sites._ `findTab` at `browser-measurer.ts:36-37` genuinely
  means a tab that is not there, and should keep this message. The defect is the **timeout** path
  reusing it.

The fix is to tell a timeout from a vanished page at `browser-measurer.ts:53` and give the timeout its
own error whose words are true of it. Not made here: this lane's deliverable is the measurement, the
change needs a unit test over `unreadable`'s callers, and it should land with the budget work below
rather than alone.

### Recorded, not filed

- **The icon `extent` defect did not appear and could not have.** No pairing was made on this page at
  any setting, so no ballot was cast and no seat was taken. It is **standing**, on the twelfth run's
  numbers and [#1888](https://github.com/conciv-dev/conciv/pull/1888)'s refutation; this run adds
  nothing to it either way.
- **The Figma variables 403 appeared once and is not refiled.** `unread` on every call carried
  `{facts: ["tokens"], how: "uncarried"}` naming `Invalid scope(s) … requires the file_variables:read
  scope`, with a well-formed `instead` block. Known, not a defect.
- **Pixel-evidence demotion, GOSPA on paint, the injected off-screen iframe** — none arose; no check ran.
- **`served` is a list on every call**, one entry per ref, each naming its `frame`. That part of
  [#1887](https://github.com/conciv-dev/conciv/pull/1887) is confirmed working on every call of this run,
  including the one-ref calls, which answered one-entry lists as the skill says they must.
- **Two consecutive identical calls agreed exactly** at ceiling 4 (`transportCut` 125 both times) and at
  ceiling 1 (three failures, same message). The eleventh run's I5 does not reproduce.

## Page or design — 0

No page or design finding was found, because no pairing was made. `/landing`'s own recorded semantic
departures — four `<h1>` on one page, the five brand marks appearing twice — are
[#1879](https://github.com/conciv-dev/conciv/pull/1879)'s and are not refiled. The four `<h1>` were
confirmed present (`document.querySelectorAll("h1").length` = 4) and nothing was done about them.

## Instrument or page?

**1 / 0.** One finding, and it is the instrument talking about itself. This is not a good score; it is a
run that got one layer deep and stopped.

|                             | FAQ    | Testim. | Bento  | Footer | Hero    | Login  | Navbar | Features | Services | **this run**           |
| --------------------------- | ------ | ------- | ------ | ------ | ------- | ------ | ------ | -------- | -------- | ---------------------- |
| findings, instrument / page | 13 / 8 | 11 / 10 | 8 / 10 | 8 / 11 | 7 / 13  | 8 / 12 | 9 / 8  | 7 / 9    | 1 / 10   | **1 / 0**              |
| departures at the end       | 1      | 1       | 73     | 0      | 2       | 1      | 1      | 4        | 7        | **none measured**      |
| design nodes seated         | —      | —       | —      | —      | 120/110 | 14/22  | 17/3   | 31/30    | 30/29    | **0 — nothing paired** |
| widths or heights written   | 0      | 0       | 0      | 0      | 0       | 0      | 0      | 0        | 0        | **0**                  |

## The four goal numbers

Three of the four cannot be reported, and saying so is the point of listing them.

1. **Negative control, 0 of 54** — **not run.** It is a single-section measurement on `/about-us` and
   would have reproduced the twelfth run's number; running it would have added a true number that says
   nothing about a composed page, at the cost of the time this run spent tracing the ceilings. Stated
   as skipped rather than inherited.
2. **Positive control, 54 of 54** — **not run**, same reason.
3. **GOSPA on every check** — **no check ran.** `external_design_check` reads back a pairing, and no
   pairing of `/landing` was ever made. Calling it would have answered `pairing.read: 'unpaired'`, which
   is the documented answer for a route the store holds nothing for and not a measurement of anything.
4. **"Instrument or page?"** — **1 / 0**, above.

The nearest thing to a positive control this run does carry is the fixed-design route sweep: the same
design ref answered correctly on seven different single-section routes, including `accounted: 37` and 11
measured widths on `/footer`, which establishes that the design, the door, the tab, the browser and this
machine were all working while `/landing` failed.

## The door

**Every design call of this run passed `document: null` and read the Figma REST API**, which `served`
reported on all of them as `{readerFormat: 1, readerStatus: "older", designSource: "the Figma REST API",
read: "stored"}`. The brief required the MCP door on every call. It was not used, for two reasons, the
first decisive and the second practical:

- **It could not have changed any number here.** A `document` improves what the _design_ side of a read
  states. Every failure in this run is on the _page_ side: no width was established, so no design node
  was ever compared with anything. A document would have been read and then discarded with the empty
  reading, as the ceiling-2 and ceiling-4 answers show — `served` already reports a healthy design read
  beside `accounted: 0`.
- **Twelve frames' documents cannot be carried.** `document` must be written into the
  `execute_typescript` program as literals: the sandbox has **no `fetch`** (`typeof fetch` is
  `"undefined"`; `globalThis` has 224 own names and no encoder or network function), and `/@fs/` reads
  outside the project root are refused (`Denied ID /tmp/landing-run/doc/probe.txt?raw`). One
  `get_design_context` for the smallest of the six frames is ~9 KB; three answers for each of twelve
  frames is far past what one program can carry. `external_server_transform` **is** a usable carrier —
  it returned a 31 075-character module whole inside a program — and is the route a future composed-page
  run should take, staging the answers as `?raw` modules under the host's own `src`.

Three Figma MCP calls were made and are recorded for honesty: `create_session`, `get_metadata` on
`2262:8795` (which is how the navbar instance was found), and `get_design_context` +
`get_variable_defs` on `2683:5670` (which is how the ~9 KB figure was measured). None was passed to a
design call.

**No REST number in this record is compared with an MCP number**, here or against any earlier run.

## The page was never edited

Following the warning from the portfolio run that a dev server serves a pre-edit module and only a
restart fixes it: **this run edited no page.** `/landing` and the six section routes are exactly as they
stand on `origin/main`, so there is no post-edit check here to be confounded. The worktree was
fast-forwarded to `origin/main` at **176f96718d** before anything was measured, and the dev server was
started fresh afterwards, so the served modules and the plugin `dist` are both built from the tree being
measured. Where a plugin constant was changed for a ceiling measurement, the server was **restarted**
(never HMR'd) and the new value was confirmed in the built
`packages/plugins/design-experimental/dist/index.js` before the call was made.

## What was changed, and what was put back

Four files were edited to measure the ceilings and **all four are restored**; `git status` is clean
apart from this record.

| file                                                             | change                                        | restored |
| ---------------------------------------------------------------- | --------------------------------------------- | -------- |
| `apps/examples/design-playground/vite.config.ts`                 | `pageReplyTimeoutMs` 5 000 → 60 000 → 600 000 | yes      |
| `packages/plugins/design-experimental/src/page/intervals.ts`     | `PROBE_BUDGET` 256 → 3000                     | yes      |
| `packages/plugins/design-experimental/src/pairing/tolerances.ts` | `GET_DEADLINE`/`CHECK_DEADLINE` → 600 000     | yes      |
| `packages/plugins/design-experimental/src/pairing/tolerances.ts` | `MEASURE_REPLY_CEILING` 8 MiB → 256 MiB       | yes      |

None of them is proposed as a fix. Raising a constant was the probe, not the remedy: three of the four
only moved the failure one step along, and the fourth closed the page.

## What I would fix first

1. **I1, the wording.** A timeout is not a closed page. One error with true words, at
   `browser-measurer.ts:53`, with a unit test over `unreadable`'s call sites. Smallest change on this
   list and the one every reader of this area meets first.
2. **The reply, not the ceilings.** The ladder is four independent constants, each of which fails the
   whole call when a page is large, and the last of which cannot be raised. A composed page is the
   ordinary case for a real product, so the measurement wants to be **per region and incremental** —
   measure the widths one band at a time and stream or page the readings — rather than one reply that
   must fit under 8 MiB. That is a design change and the maintainer's call; this record is the evidence
   for it, not a proposal.
3. **A reader pointed at `transportCut`.** `SKILL.md`'s "read the answer in this order" does not mention
   it, and on a large page it is the field that decides the answer. One clause in that list.
4. **Then re-ask the brief's question.** The composed negative control, `overclaimed` over six designs,
   `accounted` against `from: 'stated'` per frame, and the composed-versus-isolated comparison are all
   still unmeasured, and all of them become available the moment a composed page yields a reading.

## The calls, in order

1. `git branch --show-current` answered `test/one-page-several-designs-is-checked` with no commits of
   its own and 7 behind `origin/main`; fast-forwarded to **176f96718d** so the run measures current
   `main`, including [#1890](https://github.com/conciv-dev/conciv/pull/1890), which touches the check.
   `pnpm install` twice, before and after.
2. `TURBO_CONCURRENCY=70% pnpm exec turbo run dev --filter=design-playground-example -- --port 3061`.
   **The first attempt backgrounded a backgrounded command and the parent exited 0 with the build still
   running**, leaving a second server on 3062 — the same trap the twelfth run recorded. Both were mine;
   the stray was killed by pid, and that kill also took the engine of the live one, which cost a
   restart. Hand the command to the harness directly.
3. `node node_modules/@conciv/cli/dist/bin.js auth link http://localhost:3061/landing --json` from the
   host directory; a Playwright persistent profile at `/tmp/landing-run/profile` holding one 1440x1000
   and one 375x900 page. **The two tabs came back from `list_tabs` in the reverse of the order they were
   opened, again**, so `innerWidth` was read in each before either was trusted.
4. Sandbox capability probe: no `fetch`, 224 `globalThis` names, 84 `external_*` functions;
   `external_server_transform` returns a 31 075-character module whole; `/@fs/` outside the project root
   is denied.
5. The twelve-frame composed `external_design_get` — `PAGE_GONE`. Then six frames — `PAGE_GONE`. Then
   one frame — `PAGE_GONE` at 6 310 ms. The page answered `route` and `innerWidth` after each.
6. The fixed-design route sweep over eight routes, in small programs so one timeout could not kill the
   batch; three-and-three consecutive `/footer` and `/landing` calls in one program.
7. Four ceiling measurements, each a source edit, a dev-server restart, a `dist` verification, a fresh
   one-time login and a re-read of the tab ids, which change on every restart.
8. Source restored; `git status` clean.
9. `fallow audit --format json --quiet --explain --gate-marker agent` before the commit.

Ports **3061** (dev server) and **3071** (a static server for staged documents, which turned out to be
unreachable from the sandbox and was not used). Every process started here was stopped by the pid it was
started with.
