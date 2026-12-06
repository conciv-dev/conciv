import {createMemo, createUniqueId, For, Show, type JSX} from 'solid-js'
import {isEqual, range as steps, sumBy} from 'es-toolkit'
import {eq, useLiveQuery} from '@tanstack/solid-db'
import {barX, barY, colorLegend, colorLegendItems, defineChart, lineY, stack, text} from '@tanstack/charts'
import {decorative} from '@tanstack/charts/mark/decorative'
import {scaleBand} from '@tanstack/charts/scales/band'
import {scaleLinear} from '@tanstack/charts/scales/linear'
import {Chart} from '@tanstack/charts/solid'
import {tooltip} from '@tanstack/charts/tooltip'
import type {IconName} from '@conciv/frontend-plugin-api'
import type {InternalUi} from '@internal/frontend-app-api'
import {formatBucket, formatBucketSpan, formatCost, formatCount, plural, RANGES, rangeLabel} from './format.js'
import {Cost, Count} from './numbers.js'
import type {InsightsData, ResultEntry} from './insights-data.js'
import type {Range, RunStatus} from './rpc.js'
import {FILTERS, Loaded, SECTION, type SectionProps} from './loaded.js'
import {DEFAULT_FILTERS, useRefilter} from './view-state.js'

type Bucket = {readonly start: number; readonly value: number}
type StatusGroup = 'Completed' | 'Failed' | 'Other'
type StatusCount = {readonly start: number; readonly group: StatusGroup; readonly count: number}
type ServiceCount = {readonly service: string; readonly count: number}

const SERVICE_ROW = 24
const NAME_MAX = 16
const CHART_HEIGHT = 160
const MOTION = {duration: 350, easing: 'ease-out'} as const

const STATUS_GROUPS: readonly StatusGroup[] = ['Completed', 'Failed', 'Other']
const GROUP_PAINT: Record<StatusGroup, string> = {
  Completed: 'var(--chat-success)',
  Failed: 'var(--chat-danger)',
  Other: 'var(--chat-text-3)',
}
const GROUP_SWATCH: Record<StatusGroup, string> = {
  Completed: 'bg-chat-success',
  Failed: 'bg-chat-danger',
  Other: 'bg-chat-text-3',
}

const THEME = {
  foreground: 'var(--chat-text)',
  muted: 'var(--chat-text-2)',
  grid: 'var(--chat-line-soft)',
  background: 'transparent',
  palette: ['var(--chat-accent)', 'var(--chat-success)', 'var(--chat-danger)', 'var(--chat-text-3)'],
}

function readGroup(group: string | null): StatusGroup {
  if (group === 'completed') return 'Completed'
  if (group === 'failed') return 'Failed'
  return 'Other'
}

function readBuckets(entries: readonly ResultEntry[]): Bucket[] {
  return entries.map((entry) => ({start: entry.bucket ?? 0, value: entry.value}))
}

function readStep(buckets: readonly Bucket[]): number {
  const [first, second] = buckets
  return first === undefined || second === undefined ? 0 : second.start - first.start
}

function shortenName(name: string): string {
  return name.length > NAME_MAX ? `${name.slice(0, NAME_MAX)}…` : name
}

function countTicks(peak: number, count: number): {top: number; values: number[]} {
  const step = Math.max(1, Math.ceil(peak / count))
  const top = Math.max(step, Math.ceil(peak / step) * step)
  return {top, values: steps(0, top + 1, step)}
}

function bucketTicks(buckets: readonly Bucket[], width: number): number[] {
  const step = Math.ceil(buckets.length / (width < 420 ? 4 : 8))
  return buckets.filter((_, index) => (buckets.length - 1 - index) % step === 0).map((bucket) => bucket.start)
}

const TIP =
  'relative px-2.5 py-1.5 w-max max-w-56 rounded-lg bg-chat-panel text-chat-text text-chat-base font-medium leading-chat-tight tracking-chat-tight shadow-tooltip flex flex-col gap-0.5 origin-bottom anim-presence-in'
const TIP_ARROW = 'absolute bottom-px left-1/2 size-2 -translate-x-1 translate-y-1 rotate-45 rounded-xs bg-chat-panel'
const TIP_PLACEMENT = {use: tooltip, placement: 'top', offset: 6} as const

function TipCard(props: {title: string; children?: JSX.Element}): JSX.Element {
  return (
    <div class={TIP}>
      <span>{props.title}</span>
      {props.children}
      <span aria-hidden="true" class={TIP_ARROW} />
    </div>
  )
}

type Drill = () => void

function Tile(props: {
  ui: InternalUi
  label: string
  value: JSX.Element
  buckets: readonly Bucket[]
  onOpen: Drill
}): JSX.Element {
  const id = createUniqueId()
  const definition = createMemo(() => {
    const buckets = props.buckets
    const highest = Math.max(0, ...buckets.map((bucket) => bucket.value))
    const empty = highest === 0
    return defineChart(
      {
        marks: [
          lineY(buckets, {
            x: 'start',
            y: 'value',
            stroke: empty ? 'var(--chat-line-2)' : 'var(--chat-accent)',
            strokeWidth: 1.5,
          }),
        ],
        scales: {x: {scale: scaleLinear}, y: {scale: scaleLinear().domain(empty ? [-0.1, 1] : [0, highest])}},
        guides: false,
        margin: 0,
        theme: THEME,
      },
      {keyboard: false, pointer: false, tooltip: false},
    )
  })
  return (
    <div
      role="group"
      aria-labelledby={id}
      class="border border-chat-line rounded-chat-surface-md bg-chat-fill-soft flex min-w-0"
    >
      <props.ui.Button
        variant="ghost"
        size="small"
        class="rounded-chat-surface-md flex-1 min-w-0"
        onClick={() => props.onOpen()}
      >
        <span class="py-1.5 flex flex-1 flex-col gap-1 min-w-0 items-start">
          <span id={id} class="text-chat-sm text-chat-text-2">
            {props.label}
          </span>
          <span class="text-chat-lg text-chat-text-hi tabular-nums">{props.value}</span>
          <span aria-hidden="true" class="h-7 min-w-0 w-full">
            <Show when={props.buckets.length > 1}>
              <Chart definition={definition()} height={28} initialWidth={120} ariaLabel={`${props.label} over time`} />
            </Show>
          </span>
        </span>
      </props.ui.Button>
    </div>
  )
}

type ChartEmpty = {readonly icon: IconName; readonly title: string; readonly sentence: string}

function ChartBox(props: {
  ui: InternalUi
  title: string
  empty: ChartEmpty | undefined
  children: JSX.Element
}): JSX.Element {
  const id = createUniqueId()
  return (
    <section aria-labelledby={id} class="flex flex-col gap-2 min-w-0">
      <h3 id={id} class="text-chat-md text-chat-text font-normal">
        {props.title}
      </h3>
      <Show when={props.empty} fallback={<div class="min-w-0">{props.children}</div>}>
        {(empty) => (
          <props.ui.Empty
            class="border border-chat-line rounded-chat-surface-md border-dashed flex-none h-40"
            icon={<props.ui.Icon name={empty().icon} />}
            title={empty().title}
            description={empty().sentence}
          />
        )}
      </Show>
    </section>
  )
}

function CostChart(props: {
  ui: InternalUi
  range: Range
  buckets: readonly Bucket[]
  empty: ChartEmpty | undefined
}): JSX.Element {
  const definition = createMemo(() => {
    const range = props.range
    const buckets = props.buckets
    return defineChart(
      ({width}) => ({
        marks: [barY(buckets, {x: 'start', y: 'value', key: 'start', fill: 'var(--chat-accent)'})],
        scales: {
          x: {
            scale: () => scaleBand<number>().padding(0.2),
            axis: {
              ticks: {values: bucketTicks(buckets, width), format: (start: number) => formatBucket(range, start)},
              tickLabels: {thin: true},
            },
          },
          y: {scale: scaleLinear, nice: true, grid: true, axis: {ticks: {count: 4, format: formatCost}}},
        },
        theme: THEME,
      }),
      {focus: 'nearest-x', tooltip: TIP_PLACEMENT, svgAnimation: MOTION},
    )
  })
  return (
    <ChartBox ui={props.ui} title="Cost over time" empty={props.empty}>
      <Chart
        definition={definition()}
        height={CHART_HEIGHT}
        initialWidth={480}
        class="min-w-0"
        ariaLabel={`Cost over time, ${rangeLabel(props.range)}`}
        renderTooltipBody={(tip) => (
          <Show when={tip.points[0]?.datum}>
            {(bucket) => (
              <TipCard title={formatBucketSpan(props.range, bucket().start, bucket().start + readStep(props.buckets))}>
                <span class="tabular-nums">
                  <Cost ui={props.ui} value={bucket().value} />
                </span>
              </TipCard>
            )}
          </Show>
        )}
      />
    </ChartBox>
  )
}

function RunsChart(props: {
  ui: InternalUi
  range: Range
  step: number
  rows: readonly StatusCount[]
  peak: number
  empty: ChartEmpty | undefined
}): JSX.Element {
  const definition = createMemo(() => {
    const range = props.range
    const rows = props.rows
    const counts = countTicks(props.peak, 4)
    const starts = rows.filter((row) => row.group === 'Completed').map((row) => ({start: row.start, value: 0}))
    return defineChart(
      ({width}) => ({
        marks: [
          barY(rows, {
            x: 'start',
            y: 'count',
            color: 'group',
            key: (row) => `${row.group}:${row.start}`,
            layout: stack({order: STATUS_GROUPS}),
          }),
        ],
        scales: {
          x: {
            scale: () => scaleBand<number>().padding(0.2),
            axis: {
              ticks: {values: bucketTicks(starts, width), format: (start: number) => formatBucket(range, start)},
              tickLabels: {thin: true},
            },
          },
          y: {
            scale: scaleLinear().domain([0, counts.top]),
            grid: true,
            axis: {ticks: {values: counts.values, format: formatCount}},
          },
        },
        color: {
          domain: STATUS_GROUPS,
          range: STATUS_GROUPS.map((group) => GROUP_PAINT[group]),
          legend: colorLegend({
            placement: 'top',
            items: colorLegendItems({justify: 'start', gap: 12, indicator: {shape: () => 'square'}}),
          }),
        },
        theme: THEME,
      }),
      {focus: 'group-x', tooltip: TIP_PLACEMENT, svgAnimation: MOTION},
    )
  })
  return (
    <ChartBox ui={props.ui} title="Runs over time" empty={props.empty}>
      <Chart
        definition={definition()}
        height={CHART_HEIGHT}
        initialWidth={480}
        class="min-w-0"
        ariaLabel={`Runs over time, ${rangeLabel(props.range)}`}
        renderTooltipBody={(tip) => (
          <Show when={tip.points[0]?.datum}>
            {(first) => {
              const counts = () =>
                STATUS_GROUPS.map((group) => ({
                  group,
                  count: tip.points.find((point) => point.datum.group === group)?.datum.count ?? 0,
                }))
              return (
                <TipCard title={formatBucketSpan(props.range, first().start, first().start + props.step)}>
                  <For each={counts()}>
                    {(entry) => (
                      <span class="flex gap-1.5 items-center">
                        <span aria-hidden="true" class={`rounded-chat-pill size-2 ${GROUP_SWATCH[entry.group]}`} />
                        <span class="tabular-nums">
                          {entry.group} <Count ui={props.ui} value={entry.count} />
                        </span>
                      </span>
                    )}
                  </For>
                  <span class="tabular-nums">
                    Total <Count ui={props.ui} value={sumBy(counts(), (entry) => entry.count)} />
                  </span>
                </TipCard>
              )
            }}
          </Show>
        )}
      />
    </ChartBox>
  )
}

function ErrorsChart(props: {
  ui: InternalUi
  range: Range
  services: readonly ServiceCount[]
  empty: ChartEmpty | undefined
  onService: (service: string) => void
}): JSX.Element {
  const definition = createMemo(() => {
    const services = props.services
    const highest = Math.max(...services.map((entry) => entry.count))
    return defineChart(
      ({width}) => ({
        marks: [
          barX(services, {x: 'count', y: 'service', key: 'service', fill: 'var(--chat-danger)'}),
          decorative(
            text(services, {
              x: 'count',
              y: 'service',
              key: 'service',
              text: (entry) => formatCount(entry.count),
              anchor: 'start',
              dx: 4,
              fill: 'var(--chat-text-2)',
            }),
          ),
        ],
        scales: {
          x: {
            scale: scaleLinear().domain([0, countTicks(highest, width < 420 ? 3 : 6).top * 1.15]),
            grid: true,
            axis: {ticks: {values: countTicks(highest, width < 420 ? 3 : 6).values, format: formatCount}},
          },
          y: {scale: () => scaleBand<string>().padding(0.2), axis: {ticks: {format: shortenName}}},
        },
        theme: THEME,
      }),
      {focus: 'nearest-y', tooltip: TIP_PLACEMENT, svgAnimation: MOTION},
    )
  })
  return (
    <ChartBox ui={props.ui} title="Errors by service" empty={props.empty}>
      <Chart
        definition={definition()}
        height={props.services.length * SERVICE_ROW + 32}
        initialWidth={480}
        class="min-w-0"
        onSelect={(point) => {
          if (point !== null) props.onService(point.datum.service)
        }}
        ariaLabel={`Errors by service, ${rangeLabel(props.range)}`}
        renderTooltipBody={(tip) => (
          <Show when={tip.points[0]?.datum}>
            {(entry) => (
              <TipCard title={entry().service}>
                <span class="tabular-nums">
                  <Count ui={props.ui} value={entry().count} /> {plural(entry().count, 'error', 'errors')}
                </span>
              </TipCard>
            )}
          </Show>
        )}
      />
    </ChartBox>
  )
}

function useEntries(data: () => InsightsData, view: () => string) {
  return useLiveQuery((q) => {
    const id = view()
    return q
      .from({entry: data().results})
      .where(({entry}) => eq(entry.view, id))
      .orderBy(({entry}) => entry.bucket)
      .orderBy(({entry}) => entry.value, 'desc')
      .orderBy(({entry}) => entry.id)
  })
}

function readTile(tiles: readonly ResultEntry[], id: string): Bucket[] {
  return (tiles.find((entry) => entry.id === id)?.spark ?? []).map((value, index) => ({start: index, value}))
}

function readTotal(tiles: readonly ResultEntry[], id: string): number {
  return tiles.find((entry) => entry.id === id)?.value ?? 0
}

type Drills = {
  readonly runs: (statuses: RunStatus[]) => void
  readonly errors: (service: string) => void
}

function OverviewBody(props: {
  ui: InternalUi
  data: InsightsData
  range: Range
  onRange: (range: Range) => void
  drill: Drills
}): JSX.Element {
  const ids = createMemo(
    () => {
      const scope = {range: props.range}
      return {
        overview: props.data.viewId({kind: 'overview', scope}),
        cost: props.data.viewId({kind: 'series', scope, chart: 'cost'}),
        runs: props.data.viewId({kind: 'series', scope, chart: 'runs'}),
        services: props.data.viewId({kind: 'services', scope}),
      }
    },
    undefined,
    {equals: isEqual},
  )
  const tiles = useEntries(
    () => props.data,
    () => ids().overview,
  )
  const costRows = useEntries(
    () => props.data,
    () => ids().cost,
  )
  const runRows = useEntries(
    () => props.data,
    () => ids().runs,
  )
  const serviceRows = useEntries(
    () => props.data,
    () => ids().services,
  )
  const label = () => rangeLabel(props.range)
  const cost = createMemo(() => readBuckets(costRows()))
  const statusRows = createMemo(() =>
    runRows().map((entry) => ({start: entry.bucket ?? 0, group: readGroup(entry.group), count: entry.value})),
  )
  const services = createMemo(() => serviceRows().map((entry) => ({service: entry.id, count: entry.value})))
  const total = (id: string) => readTotal(tiles(), id)
  const quiet = () => total('runs') === 0 && total('errors') === 0
  const noRuns = (): ChartEmpty | undefined =>
    total('runs') === 0
      ? {icon: 'list-checks', title: 'No runs yet', sentence: `No runs in the ${label()}.`}
      : undefined
  const noCost = (): ChartEmpty | undefined =>
    total('cost') === 0
      ? {icon: 'sparkles', title: 'No cost yet', sentence: `No cost recorded in the ${label()}.`}
      : undefined
  const noErrors = (): ChartEmpty | undefined =>
    total('errors') === 0
      ? {icon: 'circle-alert', title: 'No errors', sentence: `No errors in the ${label()}.`}
      : undefined
  return (
    <div class="@container flex flex-col gap-4 min-w-0">
      <div class="gap-2 grid grid-cols-2 @md:grid-cols-4">
        <Tile
          ui={props.ui}
          label="Cost"
          value={<Cost ui={props.ui} value={total('cost')} />}
          buckets={readTile(tiles(), 'cost')}
          onOpen={() => props.drill.runs([])}
        />
        <Tile
          ui={props.ui}
          label="Runs"
          value={<Count ui={props.ui} value={total('runs')} />}
          buckets={readTile(tiles(), 'runs')}
          onOpen={() => props.drill.runs([])}
        />
        <Tile
          ui={props.ui}
          label="Failed runs"
          value={<Count ui={props.ui} value={total('failedRuns')} />}
          buckets={readTile(tiles(), 'failedRuns')}
          onOpen={() => props.drill.runs(['failed'])}
        />
        <Tile
          ui={props.ui}
          label="Errors"
          value={<Count ui={props.ui} value={total('errors')} />}
          buckets={readTile(tiles(), 'errors')}
          onOpen={() => props.drill.errors('')}
        />
      </div>
      <Show
        when={!quiet()}
        fallback={
          <props.ui.Empty
            icon={<props.ui.Icon name="inbox" />}
            title={`Nothing happened in the ${label()}`}
            description="Runs and errors show here as the agent works and the app logs."
          >
            <Show when={props.range !== '7d'}>
              <props.ui.Button size="small" variant="neutral" onClick={() => props.onRange('7d')}>
                Show last 7 days
              </props.ui.Button>
            </Show>
          </props.ui.Empty>
        }
      >
        <CostChart ui={props.ui} range={props.range} buckets={cost()} empty={noCost()} />
        <RunsChart
          ui={props.ui}
          range={props.range}
          step={readStep(cost())}
          rows={statusRows()}
          peak={Math.max(0, ...readTile(tiles(), 'runs').map((bucket) => bucket.value))}
          empty={noRuns()}
        />
        <ErrorsChart
          ui={props.ui}
          range={props.range}
          services={services()}
          empty={noErrors()}
          onService={(service) => props.drill.errors(service)}
        />
      </Show>
    </div>
  )
}

export function OverviewSection(props: SectionProps): JSX.Element {
  const {pending, refilter} = useRefilter(() => props.view)
  const showRange = (range: Range) => refilter('overview', {range})
  const range = () => props.view.state.applied.overview.range
  const drill: Drills = {
    runs: (statuses) => {
      refilter('runs', {...DEFAULT_FILTERS.runs, statuses, range: range()})
      props.view.set('section', 'Runs')
    },
    errors: (service) => {
      refilter('logs', {...DEFAULT_FILTERS.logs, levels: ['error', 'fatal'], service, range: range()})
      props.view.set('logs', 'draft', '')
      props.view.set('section', 'Logs')
    },
  }
  return (
    <div class={SECTION}>
      <div role="toolbar" aria-label="Filters" class={FILTERS}>
        <props.ui.Select<Range>
          label="Time range"
          options={RANGES}
          value={props.view.state.chosen.overview.range}
          onChange={showRange}
        />
      </div>
      <div class="overscroll-contain flex-1 min-h-0 overflow-y-auto">
        <Loaded ui={props.ui} what="overview" busy={pending()}>
          <OverviewBody ui={props.ui} data={props.data} range={range()} onRange={showRange} drill={drill} />
        </Loaded>
      </div>
    </div>
  )
}
