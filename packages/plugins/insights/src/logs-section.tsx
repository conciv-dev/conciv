import {createMemo, For, Show, Suspense, type JSX} from 'solid-js'
import {uniqBy} from 'es-toolkit'
import {useMutation, useQuery, useQueryClient, type ConcivClient} from '@conciv/client'
import type {UiMenuCheckbox} from '@conciv/frontend-plugin-api'
import type {InternalUi} from '@internal/frontend-app-api'
import {RANGES, parseData, rangeStart, shortId, type Range} from './format.js'
import {Empty, FILTERS, Loaded, Parts, SECTION, type SectionProps} from './loaded.js'
import {EVENT_LEVELS, toggled, type EventLevel, type LogSourceChoice, type View} from './view-state.js'

const SHOWN_MAX = 500
const ROW_SIZE = 58

type LogRow = Awaited<ReturnType<ConcivClient['logs']['query']>>['events'][number]

type LevelTone = 'neutral' | 'success' | 'warning' | 'danger' | 'running'

const LEVEL_TONE: Record<string, LevelTone> = {warn: 'warning', error: 'danger', fatal: 'danger'}

const LEVEL_LABEL: Record<string, string> = {
  trace: 'Trace',
  debug: 'Debug',
  info: 'Info',
  warn: 'Warn',
  error: 'Error',
  fatal: 'Fatal',
}

const SOURCE_OPTIONS: readonly {value: LogSourceChoice; label: string}[] = [
  {value: 'all', label: 'All sources'},
  {value: 'engine', label: 'Engine'},
  {value: 'client', label: 'Widget'},
]

function sourceLabel(source: string | null): string {
  if (source === 'client') return 'Widget'
  if (source === 'engine') return 'Engine'
  return source ?? ''
}

function sourceFilter(choice: LogSourceChoice): 'engine' | 'client' | undefined {
  if (choice === 'all') return undefined
  return choice
}

function levelFilter(levels: readonly EventLevel[]): EventLevel[] | undefined {
  return levels.length > 0 ? [...levels] : undefined
}

function rowFields(row: LogRow): readonly {label: string; value: string}[] {
  const fields: readonly {label: string; value: string | number | null}[] = [
    {label: 'Time', value: row.timestamp},
    {label: 'Level', value: row.level},
    {label: 'Source', value: sourceLabel(row.source)},
    {label: 'Service', value: row.service},
    {label: 'Environment', value: row.environment},
    {label: 'Session', value: row.sessionId},
    {label: 'Request', value: row.requestId},
    {label: 'Method', value: row.method},
    {label: 'Path', value: row.path},
    {label: 'Status', value: row.status},
    {label: 'Duration', value: row.durationMs === null ? null : `${row.durationMs} ms`},
    {label: 'Error', value: row.error},
  ]
  return fields.flatMap((field) =>
    field.value === null || field.value === '' ? [] : [{label: field.label, value: String(field.value)}],
  )
}

function LogEntry(props: {ui: InternalUi; row: LogRow}): JSX.Element {
  const data = createMemo(() => parseData(props.row.data))
  return (
    <props.ui.DisclosureRow
      title={props.row.message ?? props.row.error ?? ''}
      leading={<props.ui.StatusDot tone={LEVEL_TONE[props.row.level] ?? 'neutral'} />}
      description={
        <Parts
          values={[
            LEVEL_LABEL[props.row.level] ?? props.row.level,
            sourceLabel(props.row.source),
            shortId(props.row.sessionId),
          ]}
        />
      }
      trailing={
        <span class="text-chat-xs text-chat-text-3 shrink-0">
          <props.ui.RelativeTime value={new Date(props.row.timestamp)} />
        </span>
      }
    >
      <div class="flex flex-col gap-2 min-w-0">
        <dl class="text-chat-xs m-0 gap-x-3 gap-y-0.5 grid grid-cols-[auto_1fr] min-w-0">
          <For each={rowFields(props.row)}>
            {(field) => (
              <>
                <dt class="text-chat-text-3">{field.label}</dt>
                <dd class="text-chat-text-2 font-chat-mono m-0 min-w-0 break-anywhere">{field.value}</dd>
              </>
            )}
          </For>
        </dl>
        <Show when={data() !== undefined}>
          <props.ui.Json value={data()} />
        </Show>
      </div>
    </props.ui.DisclosureRow>
  )
}

function LogList(props: {ui: InternalUi; rows: readonly LogRow[]}): JSX.Element {
  return (
    <Show when={props.rows.length > 0} fallback={<Empty>No logs match these filters.</Empty>}>
      <props.ui.VirtualList label="Logs" rows={props.rows} readKey={(row) => row.id} readSize={() => ROW_SIZE}>
        {(row) => <LogEntry ui={props.ui} row={row} />}
      </props.ui.VirtualList>
    </Show>
  )
}

function LiveLogList(props: SectionProps & {view: View; stored: readonly LogRow[]}): JSX.Element {
  const tail = useQuery(() => ({
    ...props.utils().logs.tail.streamedOptions({
      input: {
        level: levelFilter(props.view.state.logs.levels),
        source: sourceFilter(props.view.state.logs.source),
      },
      fnOptions: {maxChunks: SHOWN_MAX},
    }),
    gcTime: 0,
  }))
  const rows = createMemo(() =>
    uniqBy([...(tail.data ?? []).toReversed(), ...props.stored], (row) => row.id).slice(0, SHOWN_MAX),
  )
  return <LogList ui={props.ui} rows={rows()} />
}

function KeptCallout(props: SectionProps): JSX.Element {
  const queryClient = useQueryClient()
  const levels = useQuery(() => props.utils().logs.level.liveOptions())
  const keep = useMutation(() => ({
    ...props.utils().logs.setLevel.mutationOptions(),
    onSuccess: () => queryClient.invalidateQueries({queryKey: props.utils().logs.key()}),
  }))
  const notice = createMemo(() => {
    const current = levels.data
    if (current === undefined) return undefined
    if (current.engine === 'off' && current.widget === 'off') return 'No logs are being kept'
    if (current.widget === 'off' || current.widget === 'error') return 'Widget logs below error are not kept'
    return undefined
  })
  return (
    <Show when={notice()}>
      {(title) => (
        <props.ui.Callout tone="info" title={title()}>
          <props.ui.Button
            size="small"
            variant="neutral"
            busy={keep.isPending}
            onClick={() => keep.mutate({level: 'info', scope: 'all'})}
          >
            Keep info logs
          </props.ui.Button>
        </props.ui.Callout>
      )}
    </Show>
  )
}

export function LogsSection(props: SectionProps & {view: View}): JSX.Element {
  const logs = () => props.view.state.logs
  const since = createMemo(() => new Date(rangeStart(logs().range)).toISOString())
  const events = useQuery(() =>
    props.utils().logs.query.queryOptions({
      input: {
        since: since(),
        level: levelFilter(logs().levels),
        source: sourceFilter(logs().source),
        text: logs().text === '' ? undefined : logs().text,
        limit: 200,
      },
    }),
  )
  const levelItem = (level: EventLevel): UiMenuCheckbox => ({
    type: 'checkbox',
    label: LEVEL_LABEL[level] ?? level,
    checked: logs().levels.includes(level),
    onCheckedChange: (on) => props.view.set('logs', 'levels', toggled(logs().levels, level, on)),
  })
  return (
    <div class={SECTION}>
      <Suspense>
        <KeptCallout ui={props.ui} utils={props.utils} />
      </Suspense>
      <div class={FILTERS}>
        <props.ui.Menu
          label="Level"
          trigger="button"
          icon="list-filter"
          placement="bottom-start"
          items={EVENT_LEVELS.map(levelItem)}
        />
        <props.ui.Select
          label="Source"
          options={SOURCE_OPTIONS}
          value={logs().source}
          onChange={(source) => props.view.set('logs', 'source', source)}
        />
        <props.ui.Select<Range>
          label="Time range"
          options={RANGES}
          value={logs().range}
          onChange={(range) => props.view.set('logs', 'range', range)}
        />
        <props.ui.TextInput
          type="search"
          label="Search logs"
          placeholder="Search, then Enter"
          value={logs().draft}
          onInput={(draft) => props.view.set('logs', 'draft', draft)}
          onSubmit={(text) => props.view.set('logs', 'text', text.trim())}
        />
        <props.ui.Switch label="Live" checked={logs().live} onChange={(live) => props.view.set('logs', 'live', live)} />
      </div>
      <Loaded ui={props.ui} what="logs" data={events.data} error={events.error} onRetry={() => void events.refetch()}>
        {(page) => (
          <Show when={logs().live} fallback={<LogList ui={props.ui} rows={page().events} />}>
            <LiveLogList ui={props.ui} utils={props.utils} view={props.view} stored={page().events} />
          </Show>
        )}
      </Loaded>
    </div>
  )
}
