import {createMemo, Show, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {isEqual, median, sumBy} from 'es-toolkit'
import {inArray, useLiveQuery} from '@tanstack/solid-db'
import type {UiMenuCheckbox} from '@conciv/frontend-plugin-api'
import type {InternalUi} from '@internal/frontend-app-api'
import {countLabel, formatCost, formatDuration, formatTokens, RANGES} from './format.js'
import type {InsightsData} from './insights-data.js'
import {FILTERS, Loaded, NoRows, Parts, SECTION, type SectionProps} from './loaded.js'
import {Table, type Column} from './table.js'
import {RUN_STATUSES, type Range, type Run, type RunStatus} from './rpc.js'
import {DEFAULT_FILTERS, isFiltered, toggled, useRefilter, type RunFilters, type View} from './view-state.js'

const PAGE = 50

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

export function runColumns(ui: InternalUi): Column<Run>[] {
  return [
    {
      id: 'started',
      header: 'Started',
      width: 96,
      cell: (run) => <ui.RelativeTime value={new Date(run.startedAt)} />,
    },
    {
      id: 'status',
      header: 'Status',
      width: 96,
      cell: (run) => (
        <span class="inline-flex gap-1.5 items-center">
          <ui.StatusDot tone={STATUS_TONE[run.status]} />
          {STATUS_LABEL[run.status]}
        </span>
      ),
    },
    {id: 'model', header: 'Model', cell: (run) => <span class="font-chat-mono">{run.model ?? ''}</span>},
    {
      id: 'cost',
      header: 'Cost',
      width: 72,
      cell: (run) => <span class="tabular-nums">{formatCost(run.usage?.totalCostUsd)}</span>,
    },
    {id: 'harness', header: 'Harness', width: 88, shownFrom: '2xl', cell: (run) => run.harnessId},
    {
      id: 'duration',
      header: 'Duration',
      width: 80,
      shownFrom: 'xl',
      cell: (run) => <span class="tabular-nums">{formatDuration(run.durationMs)}</span>,
    },
    {
      id: 'tokens',
      header: 'Tokens',
      width: 136,
      shownFrom: '3xl',
      cell: (run) => <span class="tabular-nums">{formatTokens(run.usage)}</span>,
    },
    {
      id: 'error',
      header: 'Error',
      shownFrom: 'md',
      cell: (run) => <span class="text-chat-danger">{run.status === 'failed' ? (run.error ?? '') : ''}</span>,
    },
  ]
}

function RunsSummary(props: {runs: readonly Run[]}): JSX.Element {
  const durations = createMemo(() => props.runs.flatMap((run) => (run.durationMs === null ? [] : [run.durationMs])))
  const statistic = (label: string, value: () => string): string =>
    durations().length > 0 ? `${label} ${value()}` : ''
  return (
    <p class="text-chat-md text-chat-text m-0 shrink-0">
      <Parts
        values={[
          countLabel(props.runs.length, 'run shown', 'runs shown'),
          `${props.runs.filter((run) => run.status === 'failed').length} failed`,
          `${formatCost(sumBy(props.runs, (run) => run.usage?.totalCostUsd ?? 0))} total`,
          statistic('median', () => formatDuration(median(durations()))),
          statistic('slowest', () => formatDuration(Math.max(...durations()))),
        ]}
      />
    </p>
  )
}

function RunsList(props: {
  ui: InternalUi
  data: InsightsData
  view: View
  shown: number
  onMore: () => void
  loadingMore: boolean
  onClear: () => void
}): JSX.Element {
  const filters = () => props.view.state.applied.runs
  const columns = createMemo(() => runColumns(props.ui))
  const query = createMemo(
    () => ({range: filters().range, statuses: [...filters().statuses], shown: props.shown}),
    undefined,
    {equals: isEqual},
  )
  const loaded = useLiveQuery((q) => {
    const {range, statuses, shown} = query()
    const base = q.from({run: props.data.runs(range)})
    const filtered = statuses.length > 0 ? base.where(({run}) => inArray(run.status, statuses)) : base
    return filtered
      .orderBy(({run}) => run.startedAt, 'desc')
      .orderBy(({run}) => run.runId, 'desc')
      .limit(shown + 1)
  })
  const runs = createMemo(() => loaded().slice(0, props.shown))
  return (
    <Show
      when={runs().length > 0}
      fallback={
        <NoRows
          ui={props.ui}
          what="runs"
          range={filters().range}
          filtered={isFiltered(props.view, 'runs')}
          onClear={props.onClear}
        />
      }
    >
      <RunsSummary runs={runs()} />
      <Table
        ui={props.ui}
        label="Runs"
        rows={runs()}
        readKey={(run) => run.runId}
        columns={columns()}
        more={loaded().length > props.shown}
        onMore={props.onMore}
        loadingMore={props.loadingMore}
      />
    </Show>
  )
}

export function RunsSection(props: SectionProps & {view: View}): JSX.Element {
  const chosen = () => props.view.state.chosen.runs
  const {pending, start, refilter} = useRefilter(() => props.view)
  const [paging, setPaging] = createStore({shown: PAGE})
  const rerun = (change: Partial<RunFilters>) => {
    refilter('runs', change)
    void start(() => setPaging('shown', PAGE))
  }
  const showMore = () => {
    const shown = paging.shown + PAGE
    void start(() => setPaging('shown', shown))
  }
  const statusItem = (status: RunStatus): UiMenuCheckbox => ({
    type: 'checkbox',
    closeOnSelect: false,
    label: STATUS_LABEL[status],
    checked: chosen().statuses.includes(status),
    onCheckedChange: (on) => rerun({statuses: toggled(chosen().statuses, status, on)}),
  })
  return (
    <div class={SECTION}>
      <div role="toolbar" aria-label="Filters" class={FILTERS}>
        <props.ui.Menu
          label={chosen().statuses.length === 0 ? 'Status' : countLabel(chosen().statuses.length, 'status', 'statuses')}
          trigger="button"
          icon="list-filter"
          placement="bottom-start"
          items={RUN_STATUSES.map(statusItem)}
        />
        <props.ui.Select<Range>
          label="Time range"
          options={RANGES}
          value={chosen().range}
          onChange={(range) => rerun({range})}
        />
      </div>
      <Loaded ui={props.ui} what="runs" busy={pending()}>
        <RunsList
          ui={props.ui}
          data={props.data}
          view={props.view}
          shown={paging.shown}
          onMore={showMore}
          loadingMore={pending()}
          onClear={() => rerun(DEFAULT_FILTERS.runs)}
        />
      </Loaded>
    </div>
  )
}
