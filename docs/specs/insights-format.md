# Insights: numbers through Ark's Format

Status: agreed (maintainer asked for `ui.FormatNumber`), built in #1399.

## Why

`packages/plugins/insights/src/format.ts` built its own `Intl.NumberFormat` instances for durations, cost and counts.
Ark already ships this (`Format.Number` in `@ark-ui/solid/format`), and the kit already wraps its siblings for plugins
(`ui.RelativeTime`, `ui.ByteSize`). A number on screen goes through Ark, so every number in the widget is formatted
one way, with one locale source (Ark's locale context).

## The plugin API

- `ctx.ui.FormatNumber(props: UiFormatNumberProps)`, next to `RelativeTime` in
  `packages/frontend-plugin-api/src/host-apis.ts`, documented with an example as its neighbours are.
- `UiFormatNumberProps`: `value: number` plus the `Intl.NumberFormatOptions` Ark's `Format.Number` takes (`style`,
  `unit`, `unitDisplay`, `currency`, `minimumFractionDigits`, `maximumFractionDigits`, `notation`, ...): the same
  props as Ark's `FormatNumberProps`, passed through. It renders Ark's `Format.Number` and nothing else.
- Only ui-kit-system may import Ark (`no-restricted-imports`), so the kit gets `FormatNumber` beside
  `relative-time.tsx` and `byte-size.tsx`: Ark's `Format.Number` with the props passed through, nothing more. The
  maintainer's request for `ui.FormatNumber` covers this kit part. `packages/frontend-app-api/src/plugin/ui.tsx` wires
  it beside `RelativeTime`.

## Insights

- Every number Insights renders as text in the DOM goes through `ui.FormatNumber`: table cells, details facts, the
  runs summary, stat tiles, chart tooltips' HTML, "N of M" lines. Where a prop took a formatted string (the stat
  tile's `value`, a fact's `value`), it takes a `JSX.Element`.
- The three kinds become small components in the plugin, each one `ui.FormatNumber` with fixed options:
  - `Duration`: milliseconds under 1s (`unit: 'millisecond'`, narrow), seconds under 1 minute (`unit: 'second'`,
    one decimal), minutes above (`unit: 'minute'`, one decimal); `–` when there is no value. Same thresholds as
    `formatDuration` today.
  - `Cost`: `style: 'currency'`, `currency: 'USD'`, the fraction digits `formatCost` uses today; `–` when none.
  - `Count`: plain grouping; tokens are `Count` of input plus output, `–` when none.
- Strings stay strings only where the DOM cannot take an element: SVG text that `@tanstack/charts` draws (axis tick
  `format` functions, bar label `text`), `aria-label`s and `title`s. Those keep plain functions in `format.ts`, with
  the same options as the components above, so a chart tick and the tooltip next to it read the same.
- Not numbers, so not Ark: dates and bucket labels (`Intl.DateTimeFormat`), plural labels (`Intl.PluralRules`),
  `shortId`, `parseMessageJson`, the ranges. They stay in `format.ts`.
- Anything in `format.ts` left without a caller is deleted.

## Known gap

The shell sets no `LocaleProvider`, so Ark formats in `en-US` while the remaining `Intl` strings use the browser's
locale. They agree for an English browser. A `LocaleProvider` in the shell is the fix; it is out of this change.

## How it is proven

- The Insights browser journey (`test/e2e/insights.e2e.test.tsx`) already reads cost, counts and durations by their
  text; it must pass unchanged.
- No new test for `FormatNumber` itself: it passes props to Ark.
