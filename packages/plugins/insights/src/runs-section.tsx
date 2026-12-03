import {createMemo, For, Show, type JSX} from 'solid-js'
import {median, sumBy} from 'es-toolkit'
import {useInfiniteQuery, type ConcivClient} from '@conciv/client'
import type {UiMenuCheckbox} from '@conciv/frontend-plugin-api'
import type {InternalUi} from '@internal/frontend-app-api'
import {countLabel, formatCost, formatDuration, formatTokens, RANGES, rangeStart, type Range} from './format.js'
import {Empty, FILTERS, LIST, Loaded, LoadMore, META, ROW, type SectionProps} from './loaded.js'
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

function RunEntry(props: {ui: InternalUi; run: RunRow}): JSX.Element {
  return (
    <li class={ROW}>
      <div class="text-chat-sm flex gap-2 min-w-0 items-center">
        <props.ui.StatusDot tone={STATUS_TONE[props.run.status]} />
        <span class="text-chat-text font-medium shrink-0">{STATUS_LABEL[props.run.status]}</span>
        <span class="text-chat-text-2 font-chat-mono min-w-0 truncate">{props.run.model ?? 'No model'}</span>
        <span class="text-chat-xs text-chat-text-3 ms-auto shrink-0">
          <props.ui.RelativeTime value={new Date(props.run.startedAt)} />
        </span>
      </div>
      <div class={META}>
        <span>{props.run.harnessId}</span>
        <span class="tabular-nums">{formatDuration(props.run.durationMs)}</span>
        <span class="tabular-nums">{formatTokens(props.run.usage)}</span>
        <span class="tabular-nums">{formatCost(props.run.usage?.totalCostUsd)}</span>
      </div>
      <Show when={props.run.status === 'failed' && props.run.error}>
        {(error) => <p class="text-chat-xs text-chat-danger m-0 break-anywhere">{error()}</p>}
      </Show>
    </li>
  )
}

function RunsSummary(props: {runs: readonly RunRow[]}): JSX.Element {
  const durations = createMemo(() => props.runs.flatMap((run) => (run.durationMs === null ? [] : [run.durationMs])))
  const title = () => `Of the ${countLabel(props.runs.length, 'run', 'runs')} loaded`
  return (
    <section aria-label={title()} class="p-2 rounded-chat-surface-md bg-chat-sunken flex flex-col gap-1">
      <h3 class="text-chat-xs text-chat-text-3 font-normal m-0">{title()}</h3>
      <div class="text-chat-sm text-chat-text-2 flex flex-wrap gap-x-3 gap-y-0.5 tabular-nums">
        <span>{`${props.runs.filter((run) => run.status === 'failed').length} failed`}</span>
        <span>{`${formatCost(sumBy(props.runs, (run) => run.usage?.totalCostUsd ?? 0))} total`}</span>
        <span>{`Median ${durations().length > 0 ? formatDuration(median(durations())) : '—'}`}</span>
        <span>{`Slowest ${durations().length > 0 ? formatDuration(Math.max(...durations())) : '—'}`}</span>
      </div>
    </section>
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
    <div class="flex flex-col gap-3 min-w-0">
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
              <RunsSummary runs={runs()} />
              <ul aria-label="Runs" class={LIST}>
                <For each={runs()}>{(run) => <RunEntry ui={props.ui} run={run} />}</For>
              </ul>
              <LoadMore
                ui={props.ui}
                more={pages.hasNextPage}
                busy={pages.isFetchingNextPage}
                onLoad={() => void pages.fetchNextPage()}
              />
            </Show>
          )
        }}
      </Loaded>
    </div>
  )
}
