import {createMemo, Show, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {isEqual, median, sumBy} from 'es-toolkit'
import {inArray, useLiveQuery} from '@tanstack/solid-db'
import {useQueryClient} from '@conciv/client'
import type {UiMenuCheckbox} from '@conciv/frontend-plugin-api'
import type {InternalUi} from '@internal/frontend-app-api'
import {sessionOptions} from './details-deps.js'
import {DetailsDrawer, openDetails} from './details-drawer.js'
import {countLabel, plural, RANGES, rangeLabel} from './format.js'
import {Cost, Count, Duration} from './numbers.js'
import {Dot, FILTERS, Loaded, NoRows, SECTION, type SectionProps} from './loaded.js'
import {RUN_STATUSES, type Range, type Run, type RunStatus} from './rpc.js'
import {runColumns, STATUS_LABEL} from './run-rows.js'
import {runTargets} from './session-details.js'
import {Table} from './table.js'
import {DEFAULT_FILTERS, toggled, useRefilter, type RunFilters} from './view-state.js'

const PAGE = 50

const LIST = new Intl.ListFormat(undefined, {type: 'disjunction'})

function filterNames(filters: RunFilters): string[] {
  return [
    filters.statuses.length > 0 ? LIST.format(filters.statuses.map((status) => STATUS_LABEL[status])) : '',
    filters.range === DEFAULT_FILTERS.runs.range ? '' : rangeLabel(filters.range),
  ].filter((name) => name !== '')
}

function RunsSummary(props: {ui: InternalUi; runs: readonly Run[]}): JSX.Element {
  const durations = createMemo(() => props.runs.flatMap((run) => (run.durationMs === null ? [] : [run.durationMs])))
  const failed = () => props.runs.filter((run) => run.status === 'failed').length
  return (
    <p class="text-chat-md text-chat-text margin-reset flex shrink-0 flex-wrap gap-x-1.5 min-w-0 tabular-nums">
      <span>
        <Count ui={props.ui} value={props.runs.length} /> {plural(props.runs.length, 'run shown', 'runs shown')}
      </span>
      <Dot />
      <span>
        <Count ui={props.ui} value={failed()} /> failed
      </span>
      <Dot />
      <span>
        <Cost ui={props.ui} value={sumBy(props.runs, (run) => run.usage?.totalCostUsd ?? 0)} /> total
      </span>
      <Show when={durations().length > 0}>
        <Dot />
        <span>
          median <Duration ui={props.ui} value={median(durations())} />
        </span>
        <Dot />
        <span>
          slowest <Duration ui={props.ui} value={Math.max(...durations())} />
        </span>
      </Show>
    </p>
  )
}

function RunsList(
  props: SectionProps & {shown: number; onMore: () => void; loadingMore: boolean; onClear: () => void},
): JSX.Element {
  const filters = () => props.view.state.applied.runs
  const columns = createMemo(() => runColumns(props.ui))
  const queryClient = useQueryClient()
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
          icon="list-checks"
          range={props.view.state.chosen.runs.range}
          fills="Runs appear here when the agent works in this project."
          filters={filterNames(props.view.state.chosen.runs)}
          onClear={props.onClear}
        />
      }
    >
      <RunsSummary ui={props.ui} runs={runs()} />
      <Table
        ui={props.ui}
        label="Runs"
        rows={runs()}
        readKey={(run) => run.runId}
        columns={columns()}
        more={loaded().length > props.shown}
        onMore={props.onMore}
        loadingMore={props.loadingMore}
        onRowClick={(run) => {
          const open = () => openDetails(props.view, 'runs', {kind: 'run', run}, runTargets(runs()))
          void queryClient.ensureQueryData(sessionOptions(props.rpc, run.sessionId)).then(open, open)
        }}
        rowHint="Opens the run details"
      />
    </Show>
  )
}

export function RunsSection(props: SectionProps): JSX.Element {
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
      <DetailsDrawer deps={props} section="runs">
        <Loaded ui={props.ui} what="runs" busy={pending()}>
          <RunsList
            {...props}
            shown={paging.shown}
            onMore={showMore}
            loadingMore={pending()}
            onClear={() => rerun(DEFAULT_FILTERS.runs)}
          />
        </Loaded>
      </DetailsDrawer>
    </div>
  )
}
