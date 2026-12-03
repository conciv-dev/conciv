import {createMemo, createUniqueId, For, Show, type JSX} from 'solid-js'
import {countBy, range as steps, sumBy} from 'es-toolkit'
import {barX, barY, colorLegend, colorLegendItems, defineChart, lineY, stack, text} from '@tanstack/charts'
import {decorative} from '@tanstack/charts/mark/decorative'
import {scaleBand} from '@tanstack/charts/scales/band'
import {scaleLinear} from '@tanstack/charts/scales/linear'
import {Chart} from '@tanstack/charts/solid'
import {tooltip} from '@tanstack/charts/tooltip'
import {keepPreviousData, useQuery, type ConcivClient, type QueryUtils} from '@conciv/client'
import type {InternalUi} from '@internal/frontend-app-api'
import {bucketize, formatBucket, formatBucketSpan, type Bucket} from './buckets.js'
import {countLabel, formatCost, formatCount, RANGES, rangeLabel, rangeStart, type Range} from './format.js'
import {Empty, FILTERS, Loaded, SECTION, type SectionProps} from './loaded.js'
import type {View} from './view-state.js'

type RunsPage = Awaited<ReturnType<ConcivClient['runs']['list']>>
type RunRow = RunsPage['runs'][number]
type ErrorRow = Awaited<ReturnType<ConcivClient['logs']['query']>>['events'][number]
type RunsCall = QueryUtils['runs']['list']['call']
type RunsInput = Parameters<RunsCall>[0]

type StatusGroup = 'Completed' | 'Failed' | 'Other'
type StatusCount = {readonly start: number; readonly group: StatusGroup; readonly count: number}
type ServiceCount = {readonly service: string; readonly count: number}
type Frame = {readonly range: Range; readonly now: number; readonly since: number}

const CAP = 2000
const RUN_PAGE = 500
const SHOWN_SERVICES = 8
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

function readGroup(run: RunRow): StatusGroup {
  if (run.status === 'completed') return 'Completed'
  if (run.status === 'failed') return 'Failed'
  return 'Other'
}

function readService(event: ErrorRow): string {
  return event.service === '' ? 'unknown' : event.service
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

async function collectRuns(
  call: RunsCall,
  input: RunsInput,
  signal: AbortSignal,
  held: readonly RunRow[],
  cursor: string | undefined,
): Promise<RunsPage> {
  const page = await call({...input, cursor}, {signal})
  const runs = [...held, ...page.runs]
  if (page.next === null || runs.length >= CAP) return {runs: runs.slice(0, CAP), next: page.next}
  return collectRuns(call, input, signal, runs, page.next)
}

const TIP =
  'relative px-2.5 py-1.5 w-max max-w-56 rounded-[8px] bg-chat-panel text-chat-text text-[12.5px] font-medium leading-[1.2] tracking-[-0.01em] [box-shadow:0_1px_2px_rgba(0,0,0,0.12),0_8px_24px_-8px_rgba(0,0,0,0.45)] flex flex-col gap-0.5 origin-bottom anim-presence-in'
const TIP_ARROW = 'absolute bottom-px left-1/2 size-2 -m-1 rotate-45 rounded-[2px] bg-chat-panel'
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

function Tile(props: {
  label: string
  value: string
  note?: string | undefined
  buckets: readonly Bucket[]
}): JSX.Element {
  const id = createUniqueId()
  const definition = createMemo(() => {
    const buckets = props.buckets
    const highest = Math.max(...buckets.map((bucket) => bucket.value))
    return defineChart(
      {
        marks: [lineY(buckets, {x: 'start', y: 'value', stroke: 'var(--chat-accent)', strokeWidth: 1.5})],
        scales: {x: {scale: scaleLinear}, y: {scale: scaleLinear().domain([0, highest > 0 ? highest : 1])}},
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
      class="p-3 border border-chat-line rounded-chat-surface-md bg-chat-fill-soft flex flex-col gap-1 min-w-0"
    >
      <span id={id} class="text-chat-sm text-chat-text-2">
        {props.label}
      </span>
      <span class="text-chat-lg text-chat-text-hi tabular-nums">{props.value}</span>
      <Show when={props.note}>{(note) => <span class="text-chat-xs text-chat-text-3">{note()}</span>}</Show>
      <div aria-hidden="true" class="h-7 min-w-0">
        <Show when={props.buckets.some((bucket) => bucket.value > 0)}>
          <Chart definition={definition()} height={28} initialWidth={120} ariaLabel={`${props.label} over time`} />
        </Show>
      </div>
    </div>
  )
}

function ChartBox(props: {title: string; empty: string | undefined; children: JSX.Element}): JSX.Element {
  const id = createUniqueId()
  return (
    <section aria-labelledby={id} class="flex flex-col gap-2 min-w-0">
      <h3 id={id} class="text-chat-md text-chat-text font-normal m-0">
        {props.title}
      </h3>
      <Show when={props.empty} fallback={<div class="min-w-0">{props.children}</div>}>
        {(sentence) => (
          <p class="text-chat-sm text-chat-text-2 m-0 text-center flex h-40 items-center justify-center">
            {sentence()}
          </p>
        )}
      </Show>
    </section>
  )
}

function CostChart(props: {range: Range; buckets: readonly Bucket[]; empty: string | undefined}): JSX.Element {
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
    <ChartBox title="Cost over time" empty={props.empty}>
      <Chart
        definition={definition()}
        height={CHART_HEIGHT}
        initialWidth={480}
        class="min-w-0"
        ariaLabel={`Cost over time, ${rangeLabel(props.range)}`}
        renderTooltipBody={(tip) => (
          <Show when={tip.points[0]?.datum}>
            {(bucket) => (
              <TipCard title={formatBucketSpan(props.range, bucket().start)}>
                <span class="tabular-nums">{formatCost(bucket().value)}</span>
              </TipCard>
            )}
          </Show>
        )}
      />
    </ChartBox>
  )
}

function RunsChart(props: {
  range: Range
  rows: readonly StatusCount[]
  peak: number
  empty: string | undefined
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
    <ChartBox title="Runs over time" empty={props.empty}>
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
                <TipCard title={formatBucketSpan(props.range, first().start)}>
                  <For each={counts()}>
                    {(entry) => (
                      <span class="flex gap-1.5 items-center">
                        <span aria-hidden="true" class={`rounded-chat-pill size-2 ${GROUP_SWATCH[entry.group]}`} />
                        <span class="tabular-nums">{`${entry.group} ${formatCount(entry.count)}`}</span>
                      </span>
                    )}
                  </For>
                  <span class="tabular-nums">{`Total ${formatCount(sumBy(counts(), (entry) => entry.count))}`}</span>
                </TipCard>
              )
            }}
          </Show>
        )}
      />
    </ChartBox>
  )
}

function ErrorsChart(props: {range: Range; services: readonly ServiceCount[]; empty: string | undefined}): JSX.Element {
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
    <ChartBox title="Errors by service" empty={props.empty}>
      <Chart
        definition={definition()}
        height={props.services.length * SERVICE_ROW + 32}
        initialWidth={480}
        class="min-w-0"
        ariaLabel={`Errors by service, ${rangeLabel(props.range)}`}
        renderTooltipBody={(tip) => (
          <Show when={tip.points[0]?.datum}>
            {(entry) => (
              <TipCard title={entry().service}>
                <span class="tabular-nums">{countLabel(entry().count, 'error', 'errors')}</span>
              </TipCard>
            )}
          </Show>
        )}
      />
    </ChartBox>
  )
}

function OverviewBody(props: {
  ui: InternalUi
  view: View
  frame: Frame
  runs: RunsPage
  errors: readonly ErrorRow[]
}): JSX.Element {
  const range = () => props.frame.range
  const label = () => rangeLabel(range())
  const runBuckets = (readValue: (run: RunRow) => number) =>
    bucketize(range(), props.frame.now, props.runs.runs, (run) => run.startedAt, readValue)
  const cost = createMemo(() => runBuckets((run) => run.usage?.totalCostUsd ?? 0))
  const counted = createMemo(() => runBuckets(() => 1))
  const failed = createMemo(() => runBuckets((run) => (run.status === 'failed' ? 1 : 0)))
  const errorBuckets = createMemo(() =>
    bucketize(
      range(),
      props.frame.now,
      props.errors,
      (event) => Date.parse(event.timestamp),
      () => 1,
    ),
  )
  const statusRows = createMemo(() =>
    STATUS_GROUPS.flatMap((group) =>
      runBuckets((run) => (readGroup(run) === group ? 1 : 0)).map((bucket) => ({
        start: bucket.start,
        group,
        count: bucket.value,
      })),
    ),
  )
  const services = createMemo(() =>
    Object.entries(countBy(props.errors, readService))
      .map(([service, count]) => ({service, count}))
      .toSorted((left, right) => right.count - left.count)
      .slice(0, SHOWN_SERVICES),
  )
  const total = (buckets: readonly Bucket[]) => sumBy(buckets, (bucket) => bucket.value)
  const quiet = () => props.runs.runs.length === 0 && props.errors.length === 0
  const noRuns = () => (props.runs.runs.length === 0 ? `No runs in the ${label()}.` : undefined)
  const noCost = () => noRuns() ?? (total(cost()) === 0 ? `No cost recorded in the ${label()}.` : undefined)
  const noErrors = () => (props.errors.length === 0 ? `No errors in the ${label()}.` : undefined)
  return (
    <div class="@container flex flex-col gap-4 min-w-0">
      <div class="gap-2 grid grid-cols-2 @md:grid-cols-4">
        <Tile label="Cost" value={formatCost(total(cost()))} buckets={cost()} />
        <Tile
          label="Runs"
          value={formatCount(total(counted()))}
          note={props.runs.next === null ? undefined : `first ${formatCount(CAP)} runs`}
          buckets={counted()}
        />
        <Tile label="Failed runs" value={formatCount(total(failed()))} buckets={failed()} />
        <Tile
          label="Errors"
          value={formatCount(total(errorBuckets()))}
          note={props.errors.length >= CAP ? `first ${formatCount(CAP)} errors` : undefined}
          buckets={errorBuckets()}
        />
      </div>
      <Show
        when={!quiet()}
        fallback={
          <div class="flex flex-col items-center">
            <Empty>{`Nothing happened in the ${label()}.`}</Empty>
            <Show when={range() !== '7d'}>
              <props.ui.Button size="small" variant="neutral" onClick={() => props.view.set('overview', 'range', '7d')}>
                Show last 7 days
              </props.ui.Button>
            </Show>
          </div>
        }
      >
        <CostChart range={range()} buckets={cost()} empty={noCost()} />
        <RunsChart
          range={range()}
          rows={statusRows()}
          peak={Math.max(...counted().map((bucket) => bucket.value))}
          empty={noRuns()}
        />
        <ErrorsChart range={range()} services={services()} empty={noErrors()} />
      </Show>
    </div>
  )
}

export function OverviewSection(props: SectionProps & {view: View}): JSX.Element {
  const frame = createMemo((): Frame => {
    const range = props.view.state.overview.range
    const now = Date.now()
    return {range, now, since: rangeStart(range, now)}
  })
  const runsInput = createMemo(() => ({since: frame().since, limit: RUN_PAGE}))
  const runs = useQuery(() => ({
    ...props.utils().runs.list.queryOptions({input: runsInput()}),
    queryFn: ({signal}: {signal: AbortSignal}) =>
      collectRuns(props.utils().runs.list.call, runsInput(), signal, [], undefined),
    placeholderData: keepPreviousData,
  }))
  const errors = useQuery(() => ({
    ...props.utils().logs.query.queryOptions({
      input: {since: new Date(frame().since).toISOString(), where: 'level == "error" || level == "fatal"', limit: CAP},
    }),
    placeholderData: keepPreviousData,
  }))
  const refreshing = () => runs.isPlaceholderData || errors.isPlaceholderData
  const shown = createMemo((previous: Frame | undefined): Frame =>
    refreshing() && previous !== undefined ? previous : frame(),
  )
  return (
    <div class={SECTION}>
      <div role="toolbar" aria-label="Filters" class={FILTERS}>
        <props.ui.Select<Range>
          label="Time range"
          options={RANGES}
          value={frame().range}
          onChange={(range) => props.view.set('overview', 'range', range)}
        />
      </div>
      <div class="overscroll-contain flex-1 min-h-0 overflow-y-auto">
        <Loaded
          ui={props.ui}
          what="runs"
          data={runs.data}
          error={runs.error}
          busy={refreshing()}
          onRetry={() => void runs.refetch()}
        >
          {(runPage) => (
            <Loaded
              ui={props.ui}
              what="errors"
              data={errors.data}
              error={errors.error}
              onRetry={() => void errors.refetch()}
            >
              {(errorPage) => (
                <OverviewBody
                  ui={props.ui}
                  view={props.view}
                  frame={shown()}
                  runs={runPage()}
                  errors={errorPage().events}
                />
              )}
            </Loaded>
          )}
        </Loaded>
      </div>
    </div>
  )
}
