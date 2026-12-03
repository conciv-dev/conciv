import {createMemo, Show, type JSX} from 'solid-js'
import {median, sumBy} from 'es-toolkit'
import {keepPreviousData, useInfiniteQuery, type ConcivClient} from '@conciv/client'
import type {UiMenuCheckbox} from '@conciv/frontend-plugin-api'
import type {InternalDataTableColumn, InternalUi} from '@internal/frontend-app-api'
import {CONTAINER, FittedTable, type ShownFrom} from './fitted-table.js'
import {countLabel, formatCost, formatDuration, formatTokens, RANGES, rangeStart, type Range} from './format.js'
import {Empty, FILTERS, Loaded, Parts, SECTION, type SectionProps} from './loaded.js'
import {RUN_STATUSES, toggled, type RunStatus, type View} from './view-state.js'

type RunRow = Awaited<ReturnType<ConcivClient['runs']['list']>>['runs'][number]

type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'running'

const STATUS_LABEL: Record<RunStatus, string> = {
  running: 'Running',
  interrupted: 'Interrupted',
  completed: 'Completed',
  failed: 'Failed',
  aborted: 'Stopped',
}

const STATUS_TONE: Record<RunStatus, Tone> = {
  running: 'running',
  interrupted: 'warning',
  completed: 'success',
  failed: 'danger',
  aborted: 'neutral',
}

const RUN_SHOWN_FROM: ShownFrom = {
  error: CONTAINER.md,
  duration: CONTAINER.xl,
  harness: CONTAINER['2xl'],
  tokens: CONTAINER['3xl'],
}

function runColumns(ui: InternalUi): InternalDataTableColumn<RunRow>[] {
  return [
    {
      id: 'started',
      header: 'Started',
      size: 96,
      accessorFn: (run) => run.startedAt,
      cell: (context) => <ui.RelativeTime value={new Date(context.row.original.startedAt)} />,
    },
    {
      id: 'status',
      header: 'Status',
      size: 96,
      accessorFn: (run) => STATUS_LABEL[run.status],
      cell: (context) => (
        <span class="inline-flex gap-1.5 items-center">
          <ui.StatusDot tone={STATUS_TONE[context.row.original.status]} />
          {STATUS_LABEL[context.row.original.status]}
        </span>
      ),
    },
    {
      id: 'model',
      header: 'Model',
      minSize: 64,
      accessorFn: (run) => run.model ?? '',
      cell: (context) => <span class="font-chat-mono">{context.row.original.model ?? ''}</span>,
    },
    {
      id: 'cost',
      header: 'Cost',
      size: 72,
      accessorFn: (run) => run.usage?.totalCostUsd ?? 0,
      cell: (context) => <span class="tabular-nums">{formatCost(context.row.original.usage?.totalCostUsd)}</span>,
    },
    {id: 'harness', header: 'Harness', size: 88, accessorFn: (run) => run.harnessId},
    {
      id: 'duration',
      header: 'Duration',
      size: 80,
      accessorFn: (run) => run.durationMs ?? 0,
      cell: (context) => <span class="tabular-nums">{formatDuration(context.row.original.durationMs)}</span>,
    },
    {
      id: 'tokens',
      header: 'Tokens',
      size: 136,
      accessorFn: (run) => (run.usage?.inputTokens ?? 0) + (run.usage?.outputTokens ?? 0),
      cell: (context) => <span class="tabular-nums">{formatTokens(context.row.original.usage)}</span>,
    },
    {
      id: 'error',
      header: 'Error',
      minSize: 96,
      accessorFn: (run) => (run.status === 'failed' ? (run.error ?? '') : ''),
      cell: (context) => <span class="text-chat-danger">{String(context.getValue())}</span>,
    },
  ]
}

function RunsSummary(props: {runs: readonly RunRow[]}): JSX.Element {
  const durations = createMemo(() => props.runs.flatMap((run) => (run.durationMs === null ? [] : [run.durationMs])))
  const statistic = (label: string, value: () => string): string =>
    durations().length > 0 ? `${label} ${value()}` : ''
  return (
    <p class="text-chat-md text-chat-text m-0 shrink-0">
      <Parts
        values={[
          countLabel(props.runs.length, 'run', 'runs'),
          `${props.runs.filter((run) => run.status === 'failed').length} failed`,
          `${formatCost(sumBy(props.runs, (run) => run.usage?.totalCostUsd ?? 0))} total`,
          statistic('median', () => formatDuration(median(durations()))),
          statistic('slowest', () => formatDuration(Math.max(...durations()))),
        ]}
      />
    </p>
  )
}

export function RunsSection(props: SectionProps & {view: View}): JSX.Element {
  const filters = () => props.view.state.runs
  const since = createMemo(() => rangeStart(filters().range))
  const pages = useInfiniteQuery(() => ({
    ...props.utils().runs.list.infiniteOptions({
      input: (cursor: string | null) => ({
        status: filters().statuses.length > 0 ? [...filters().statuses] : undefined,
        since: since(),
        limit: 50,
        cursor: cursor ?? undefined,
      }),
      initialPageParam: null,
      getNextPageParam: (page) => page.next,
    }),
    placeholderData: keepPreviousData,
  }))
  const columns = createMemo(() => runColumns(props.ui))
  const statusItem = (status: RunStatus): UiMenuCheckbox => ({
    type: 'checkbox',
    label: STATUS_LABEL[status],
    checked: filters().statuses.includes(status),
    onCheckedChange: (on) => props.view.set('runs', 'statuses', toggled(filters().statuses, status, on)),
  })
  return (
    <div class={SECTION}>
      <div role="toolbar" aria-label="Filters" class={FILTERS}>
        <props.ui.Menu
          label="Status"
          trigger="button"
          icon="list-filter"
          placement="bottom-start"
          items={RUN_STATUSES.map(statusItem)}
        />
        <props.ui.Select<Range>
          label="Time range"
          options={RANGES}
          value={filters().range}
          onChange={(range) => props.view.set('runs', 'range', range)}
        />
      </div>
      <Loaded
        ui={props.ui}
        what="runs"
        data={pages.data}
        error={pages.error}
        busy={pages.isPlaceholderData}
        onRetry={() => void pages.refetch()}
      >
        {(data) => {
          const runs = createMemo(() => data().pages.flatMap((page) => page.runs))
          return (
            <Show when={runs().length > 0} fallback={<Empty>No runs match these filters.</Empty>}>
              <RunsSummary runs={runs()} />
              <FittedTable
                ui={props.ui}
                shownFrom={RUN_SHOWN_FROM}
                label="Runs"
                dense
                rows={runs()}
                columns={columns()}
                getRowId={(run) => run.runId}
                more={pages.hasNextPage}
                onReachMore={() => (pages.isFetchingNextPage ? undefined : pages.fetchNextPage())}
              />
            </Show>
          )
        }}
      </Loaded>
    </div>
  )
}
