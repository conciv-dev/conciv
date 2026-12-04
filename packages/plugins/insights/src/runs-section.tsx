import {createMemo, Show, useTransition, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {isEqual, median, sumBy} from 'es-toolkit'
import {inArray, useLiveQuery} from '@tanstack/solid-db'
import type {UiMenuCheckbox} from '@conciv/frontend-plugin-api'
import type {InternalUi} from '@internal/frontend-app-api'
import {countLabel, formatCost, formatDuration, formatTokens, RANGES} from './format.js'
import type {InsightsData} from './insights-data.js'
import {Empty, FILTERS, Loaded, Parts, SECTION, type SectionProps} from './loaded.js'
import {Table, type Column} from './table.js'
import {RUN_STATUSES, type Range, type Run, type RunStatus} from './rpc.js'
import {toggled, type View} from './view-state.js'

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

function runColumns(ui: InternalUi): Column<Run>[] {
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
}): JSX.Element {
  const filters = () => props.view.state.runs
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
    <Show when={runs().length > 0} fallback={<Empty>No runs match these filters.</Empty>}>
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
  const filters = () => props.view.state.runs
  const [pending, start] = useTransition()
  const [paging, setPaging] = createStore({shown: PAGE})
  const refilter = (change: Partial<View['state']['runs']>) => {
    const set = props.view.set
    void start(() => {
      setPaging('shown', PAGE)
      set('runs', change)
    })
  }
  const showMore = () => {
    const shown = paging.shown + PAGE
    void start(() => setPaging('shown', shown))
  }
  const statusItem = (status: RunStatus): UiMenuCheckbox => ({
    type: 'checkbox',
    label: STATUS_LABEL[status],
    checked: filters().statuses.includes(status),
    onCheckedChange: (on) => refilter({statuses: toggled(filters().statuses, status, on)}),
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
          onChange={(range) => refilter({range})}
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
        />
      </Loaded>
    </div>
  )
}
