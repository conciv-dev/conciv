import {createMemo, Show, type JSX} from 'solid-js'
import {median, sumBy} from 'es-toolkit'
import {useInfiniteQuery, type ConcivClient} from '@conciv/client'
import type {UiMenuCheckbox} from '@conciv/frontend-plugin-api'
import type {InternalUi} from '@internal/frontend-app-api'
import {countLabel, formatCost, formatDuration, formatTokens, RANGES, rangeStart, type Range} from './format.js'
import {Empty, FILTERS, Loaded, Parts, SECTION, type SectionProps} from './loaded.js'
import {RUN_STATUSES, toggled, type RunStatus, type View} from './view-state.js'

const ROW_SIZE = 62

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

function RunEntry(props: {ui: InternalUi; run: RunRow}): JSX.Element {
  return (
    <props.ui.SettingsRow
      title={
        <>
          <props.ui.StatusDot tone={STATUS_TONE[props.run.status]} />
          <span>{STATUS_LABEL[props.run.status]}</span>
          <Show when={props.run.model}>
            {(model) => <span class="text-chat-text-2 font-chat-mono font-normal min-w-0 truncate">{model()}</span>}
          </Show>
        </>
      }
      description={
        <>
          <Parts
            values={[
              props.run.harnessId,
              formatDuration(props.run.durationMs),
              formatTokens(props.run.usage),
              formatCost(props.run.usage?.totalCostUsd),
            ]}
          />
          <Show when={props.run.status === 'failed' && props.run.error}>
            {(error) => <span class="text-chat-danger block break-anywhere">{error()}</span>}
          </Show>
        </>
      }
    >
      <span class="text-chat-xs text-chat-text-3 shrink-0">
        <props.ui.RelativeTime value={new Date(props.run.startedAt)} />
      </span>
    </props.ui.SettingsRow>
  )
}

function RunsSummary(props: {ui: InternalUi; runs: readonly RunRow[]}): JSX.Element {
  const durations = createMemo(() => props.runs.flatMap((run) => (run.durationMs === null ? [] : [run.durationMs])))
  const statistic = (label: string, value: () => string): string =>
    durations().length > 0 ? `${label} ${value()}` : ''
  return (
    <props.ui.SettingsSection title={`Of the ${countLabel(props.runs.length, 'run', 'runs')} loaded`}>
      <props.ui.SettingsRow
        title={`${props.runs.filter((run) => run.status === 'failed').length} failed`}
        description={
          <Parts
            values={[
              `${formatCost(sumBy(props.runs, (run) => run.usage?.totalCostUsd ?? 0))} total`,
              statistic('Median', () => formatDuration(median(durations()))),
              statistic('Slowest', () => formatDuration(Math.max(...durations()))),
            ]}
          />
        }
      />
    </props.ui.SettingsSection>
  )
}

export function RunsSection(props: SectionProps & {view: View}): JSX.Element {
  const filters = () => props.view.state.runs
  const since = createMemo(() => rangeStart(filters().range))
  const pages = useInfiniteQuery(() =>
    props.utils().runs.list.infiniteOptions({
      input: (cursor: string | null) => ({
        status: filters().statuses.length > 0 ? [...filters().statuses] : undefined,
        since: since(),
        limit: 50,
        cursor: cursor ?? undefined,
      }),
      initialPageParam: null,
      getNextPageParam: (page) => page.next,
    }),
  )
  const statusItem = (status: RunStatus): UiMenuCheckbox => ({
    type: 'checkbox',
    label: STATUS_LABEL[status],
    checked: filters().statuses.includes(status),
    onCheckedChange: (on) => props.view.set('runs', 'statuses', toggled(filters().statuses, status, on)),
  })
  return (
    <div class={SECTION}>
      <div class={FILTERS}>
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
      <Loaded ui={props.ui} what="runs" data={pages.data} error={pages.error} onRetry={() => void pages.refetch()}>
        {(data) => {
          const runs = createMemo(() => data().pages.flatMap((page) => page.runs))
          return (
            <Show when={runs().length > 0} fallback={<Empty>No runs match these filters.</Empty>}>
              <RunsSummary ui={props.ui} runs={runs()} />
              <props.ui.VirtualList
                label="Runs"
                rows={runs()}
                readKey={(run) => run.runId}
                readSize={() => ROW_SIZE}
                more={pages.hasNextPage}
                onReachMore={() => (pages.isFetchingNextPage ? undefined : pages.fetchNextPage())}
              >
                {(run) => <RunEntry ui={props.ui} run={run} />}
              </props.ui.VirtualList>
            </Show>
          )
        }}
      </Loaded>
    </div>
  )
}
