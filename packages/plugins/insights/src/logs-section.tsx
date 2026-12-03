import {createMemo, For, Show, Suspense, type JSX} from 'solid-js'
import {isPlainObject, uniqBy} from 'es-toolkit'
import {keepPreviousData, useMutation, useQuery, useQueryClient, type ConcivClient} from '@conciv/client'
import type {UiMenuCheckbox} from '@conciv/frontend-plugin-api'
import type {InternalDataTableColumn, InternalUi} from '@internal/frontend-app-api'
import {CONTAINER, FittedTable, type ShownFrom} from './fitted-table.js'
import {RANGES, parseData, rangeStart, shortId, type Range} from './format.js'
import {Empty, FILTERS, Loaded, SECTION, type SectionProps} from './loaded.js'
import {EVENT_LEVELS, toggled, type EventLevel, type LogSourceChoice, type View} from './view-state.js'

const SHOWN_MAX = 500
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

const LOG_SHOWN_FROM: ShownFrom = {source: CONTAINER.md, session: CONTAINER.xl}

function isEngineCall(row: LogRow): boolean {
  const data = parseData(row.data)
  return isPlainObject(data) && 'rpc' in data
}

function levelFilter(levels: readonly EventLevel[]): EventLevel[] | undefined {
  return levels.length > 0 ? [...levels] : undefined
}

function rowFields(row: LogRow): readonly {label: string; value: string}[] {
  const fields: readonly {label: string; value: string | number | null}[] = [
    {label: 'Time', value: row.timestamp},
    {label: 'Message', value: row.message},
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

type LogEntry = {readonly row: LogRow; readonly count: number}

function readMessageObject(row: LogRow): Readonly<Record<string, unknown>> | undefined {
  const text = row.message ?? ''
  if (!text.startsWith('{')) return undefined
  const parsed = parseData(text)
  return isPlainObject(parsed) && typeof parsed.msg === 'string' ? parsed : undefined
}

const MESSAGE_FIELD = /^\{"msg":("(?:[^"\\]|\\.)*")/

function readMessage(row: LogRow): string {
  const text = row.message ?? row.error ?? ''
  const msg = readMessageObject(row)?.msg ?? parseData(MESSAGE_FIELD.exec(text)?.[1] ?? null)
  return typeof msg === 'string' ? msg : text
}

function readRepeatKey(row: LogRow): string {
  return JSON.stringify([Math.floor(Date.parse(row.timestamp) / 1000), row.level, row.source, readMessage(row)])
}

function collapseRepeats(rows: readonly LogRow[]): LogEntry[] {
  const entries: {row: LogRow; count: number}[] = []
  const positions = new Map<string, number>()
  for (const row of rows) {
    const key = readRepeatKey(row)
    const position = positions.get(key)
    const entry = position === undefined ? undefined : entries[position]
    if (entry === undefined) {
      positions.set(key, entries.length)
      entries.push({row, count: 1})
      continue
    }
    entry.count += 1
  }
  return entries
}

function logColumns(ui: InternalUi): InternalDataTableColumn<LogEntry>[] {
  return [
    {
      id: 'time',
      header: 'Time',
      size: 96,
      accessorFn: (entry) => entry.row.timestamp,
      cell: (context) => <ui.RelativeTime value={new Date(context.row.original.row.timestamp)} />,
    },
    {
      id: 'level',
      header: 'Level',
      size: 80,
      accessorFn: (entry) => entry.row.level,
      cell: (context) => (
        <span class="inline-flex gap-1.5 items-center">
          <ui.StatusDot tone={LEVEL_TONE[context.row.original.row.level] ?? 'neutral'} />
          {LEVEL_LABEL[context.row.original.row.level] ?? context.row.original.row.level}
        </span>
      ),
    },
    {id: 'source', header: 'Source', size: 80, accessorFn: (entry) => sourceLabel(entry.row.source)},
    {
      id: 'message',
      header: 'Message',
      minSize: 120,
      accessorFn: (entry) => readMessage(entry.row),
      cell: (context) => (
        <>
          {readMessage(context.row.original.row)}
          <Show when={context.row.original.count > 1}>
            <span class="text-chat-text-3">{` ×${context.row.original.count}`}</span>
          </Show>
        </>
      ),
    },
    {
      id: 'session',
      header: 'Session',
      size: 120,
      accessorFn: (entry) => shortId(entry.row.sessionId),
      cell: (context) => <span class="font-chat-mono">{shortId(context.row.original.row.sessionId)}</span>,
    },
  ]
}

function LogDetails(props: {ui: InternalUi; row: LogRow}): JSX.Element {
  const data = createMemo(() => parseData(props.row.data))
  const messageObject = createMemo(() => readMessageObject(props.row))
  return (
    <section
      aria-label="Log details"
      class="pt-3 border-t border-chat-line-soft flex shrink-0 flex-col gap-2 max-h-1/2 min-w-0 overflow-y-auto"
    >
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
      <Show when={messageObject()}>{(value) => <props.ui.Json value={value()} />}</Show>
      <Show when={data() !== undefined}>
        <props.ui.Json value={data()} />
      </Show>
    </section>
  )
}

function LogList(props: {ui: InternalUi; view: View; rows: readonly LogRow[]}): JSX.Element {
  const columns = createMemo(() => logColumns(props.ui))
  const shown = createMemo(() =>
    props.view.state.logs.engineCalls ? props.rows : props.rows.filter((row) => !isEngineCall(row)),
  )
  const entries = createMemo(() => collapseRepeats(shown()))
  const opened = createMemo(() => entries().find((entry) => entry.row.id === props.view.state.logs.opened)?.row)
  return (
    <Show when={shown().length > 0} fallback={<Empty>No logs match these filters.</Empty>}>
      <FittedTable
        ui={props.ui}
        shownFrom={LOG_SHOWN_FROM}
        label="Logs"
        dense
        rows={entries()}
        columns={columns()}
        getRowId={(entry) => entry.row.id}
        onRowClick={(entry) =>
          props.view.set('logs', 'opened', props.view.state.logs.opened === entry.row.id ? undefined : entry.row.id)
        }
      />
      <Show when={opened()}>{(row) => <LogDetails ui={props.ui} row={row()} />}</Show>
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
  return <LogList ui={props.ui} view={props.view} rows={rows()} />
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
  const events = useQuery(() => ({
    ...props.utils().logs.query.queryOptions({
      input: {
        since: since(),
        level: levelFilter(logs().levels),
        source: sourceFilter(logs().source),
        text: logs().text === '' ? undefined : logs().text,
        limit: 200,
      },
    }),
    placeholderData: keepPreviousData,
  }))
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
      <div role="toolbar" aria-label="Filters" class={FILTERS}>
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
          class="flex-1 min-w-40"
          value={logs().draft}
          onInput={(draft) => props.view.set('logs', 'draft', draft)}
          onSubmit={(text) => props.view.set('logs', 'text', text.trim())}
        />
        <span class="flex flex-wrap gap-x-3 gap-y-2 items-center">
          <props.ui.Switch
            label="Engine calls"
            checked={logs().engineCalls}
            onChange={(engineCalls) => props.view.set('logs', 'engineCalls', engineCalls)}
          />
          <props.ui.Switch
            label="Live"
            checked={logs().live}
            onChange={(live) => props.view.set('logs', 'live', live)}
          />
        </span>
      </div>
      <Loaded
        ui={props.ui}
        what="logs"
        data={events.data}
        error={events.error}
        busy={events.isPlaceholderData}
        onRetry={() => void events.refetch()}
      >
        {(page) => (
          <Show when={logs().live} fallback={<LogList ui={props.ui} view={props.view} rows={page().events} />}>
            <LiveLogList ui={props.ui} utils={props.utils} view={props.view} stored={page().events} />
          </Show>
        )}
      </Loaded>
    </div>
  )
}
