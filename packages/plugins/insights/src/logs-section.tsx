import {createMemo, For, onCleanup, Show, Suspense, untrack, useTransition, type JSX} from 'solid-js'
import {isEqual, isPlainObject} from 'es-toolkit'
import {eq, ilike, inArray, useLiveQuery} from '@tanstack/solid-db'
import {useMutation, useQuery, useQueryClient, type QueryUtils} from '@conciv/client'
import type {UiMenuCheckbox} from '@conciv/frontend-plugin-api'
import type {EventLevel} from '@conciv/protocol'
import type {InternalUi} from '@internal/frontend-app-api'
import {RANGES, parseMessageJson, shortId} from './format.js'
import type {Range} from './rpc.js'
import type {InsightsData, LogRow} from './insights-data.js'
import {Empty, FILTERS, Loaded, SECTION, type SectionProps} from './loaded.js'
import {Table, type Column} from './table.js'
import {EVENT_LEVELS, toggled, type LogSourceChoice, type View} from './view-state.js'

const SHOWN = 200

type LogFilters = {
  readonly levels: readonly EventLevel[]
  readonly source: LogSourceChoice
  readonly text: string
  readonly range: Range
  readonly engineCalls: boolean
}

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

function isEngineCall(row: LogRow): boolean {
  return row.data !== null && Object.hasOwn(row.data, 'rpc')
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
  const parsed = parseMessageJson(text)
  return isPlainObject(parsed) && typeof parsed.msg === 'string' ? parsed : undefined
}

const MESSAGE_FIELD = /^\{"msg":("(?:[^"\\]|\\.)*")/

function readMessage(row: LogRow): string {
  const text = row.message ?? row.error ?? ''
  const quoted = MESSAGE_FIELD.exec(text)?.[1]
  const msg = readMessageObject(row)?.msg ?? (quoted === undefined ? undefined : parseMessageJson(quoted))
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

function logColumns(ui: InternalUi): Column<LogEntry>[] {
  return [
    {
      id: 'time',
      header: 'Time',
      width: 96,
      cell: (entry) => <ui.RelativeTime value={new Date(entry.row.timestamp)} />,
    },
    {
      id: 'level',
      header: 'Level',
      width: 80,
      cell: (entry) => (
        <span class="inline-flex gap-1.5 items-center">
          <ui.StatusDot tone={LEVEL_TONE[entry.row.level] ?? 'neutral'} />
          {LEVEL_LABEL[entry.row.level] ?? entry.row.level}
        </span>
      ),
    },
    {id: 'source', header: 'Source', width: 80, shownFrom: 'md', cell: (entry) => sourceLabel(entry.row.source)},
    {
      id: 'message',
      header: 'Message',
      cell: (entry) => (
        <>
          {readMessage(entry.row)}
          <Show when={entry.count > 1}>
            <span class="text-chat-text-3">{` ×${entry.count}`}</span>
          </Show>
        </>
      ),
    },
    {
      id: 'session',
      header: 'Session',
      width: 120,
      shownFrom: 'xl',
      cell: (entry) => <span class="font-chat-mono">{shortId(entry.row.sessionId)}</span>,
    },
  ]
}

function LogDetails(props: {ui: InternalUi; row: LogRow}): JSX.Element {
  const messageObject = createMemo(() => readMessageObject(props.row))
  return (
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
      <Show when={messageObject()}>{(value) => <props.ui.Json value={value()} />}</Show>
      <Show when={props.row.data}>{(data) => <props.ui.Json value={data()} />}</Show>
    </div>
  )
}

function readFilters(view: View): LogFilters {
  const logs = view.state.logs
  return {
    levels: [...logs.levels],
    source: logs.source,
    text: logs.text,
    range: logs.range,
    engineCalls: logs.engineCalls,
  }
}

function matchesFilters(row: LogRow, filters: LogFilters): boolean {
  return (
    (filters.levels.length === 0 || filters.levels.some((level) => level === row.level)) &&
    (filters.source === 'all' || row.source === filters.source) &&
    (filters.engineCalls || !isEngineCall(row)) &&
    (row.message ?? '').toLowerCase().includes(filters.text.toLowerCase())
  )
}

function LogList(props: {ui: InternalUi; view: View; data: InsightsData; busy: boolean}): JSX.Element {
  const columns = createMemo(() => logColumns(props.ui))
  const filters = createMemo(() => readFilters(props.view), undefined, {equals: isEqual})
  const rows = useLiveQuery((q) => {
    const {levels: chosen, range, engineCalls, source, text} = filters()
    const levels = [...chosen]
    const base = q.from({log: props.data.logs(range, engineCalls)})
    const leveled = levels.length > 0 ? base.where(({log}) => inArray(log.level, levels)) : base
    const sourced = source === 'all' ? leveled : leveled.where(({log}) => eq(log.source, source))
    const searched = text === '' ? sourced : sourced.where(({log}) => ilike(log.message, `%${text}%`))
    return searched
      .orderBy(({log}) => log.timestamp, {direction: 'desc', stringSort: 'lexical'})
      .orderBy(({log}) => log.id, {direction: 'desc', stringSort: 'lexical'})
      .limit(SHOWN)
  })
  const entries = createMemo(() => collapseRepeats(rows()))
  const opened = createMemo(() => entries().find((entry) => entry.row.id === props.view.state.logs.opened)?.row)
  const shown = createMemo((previous: LogRow | undefined) => opened() ?? previous)
  const close = (open: boolean): void => {
    if (open) return
    props.view.set('logs', 'opened', undefined)
  }
  return (
    <Show when={rows().length > 0} fallback={<Empty>No logs match these filters.</Empty>}>
      <div class="flex flex-1 flex-col min-h-0 relative overflow-hidden isolate">
        <Table
          ui={props.ui}
          label="Logs"
          rows={entries()}
          readKey={(entry) => `${entry.row.id}|${entry.count}`}
          columns={columns()}
          busy={props.busy}
          onRowClick={(entry) => props.view.set('logs', 'opened', entry.row.id)}
        />
        <props.ui.Drawer open={opened() !== undefined} onOpenChange={close} title="Log details" contained>
          <Show when={shown()}>{(row) => <LogDetails ui={props.ui} row={row()} />}</Show>
        </props.ui.Drawer>
      </div>
    </Show>
  )
}

async function followTail(
  utils: QueryUtils,
  data: InsightsData,
  filters: LogFilters,
  signal: AbortSignal,
): Promise<void> {
  const events = await utils.logs.tail.call(
    {
      level: filters.levels.length > 0 ? [...filters.levels] : undefined,
      source: filters.source === 'all' ? undefined : filters.source,
    },
    {signal},
  )
  const collection = data.logs(filters.range, filters.engineCalls)
  for await (const event of events) {
    if (matchesFilters(event, filters)) await collection.utils.writeUpsert(event)
  }
}

function LiveTail(props: {utils: () => QueryUtils; data: InsightsData; filters: LogFilters}): JSX.Element {
  const controller = new AbortController()
  onCleanup(() => controller.abort())
  void untrack(() => followTail(props.utils(), props.data, props.filters, controller.signal)).catch(() => undefined)
  return null
}

function KeptCallout(props: {ui: InternalUi; utils: () => QueryUtils}): JSX.Element {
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
  const [pending, start] = useTransition()
  const refilter = (change: Partial<View['state']['logs']>) => {
    const set = props.view.set
    void start(() => set('logs', change))
  }
  const tailFilters = createMemo(() => (logs().live ? readFilters(props.view) : undefined))
  const levelItem = (level: EventLevel): UiMenuCheckbox => ({
    type: 'checkbox',
    label: LEVEL_LABEL[level] ?? level,
    checked: logs().levels.includes(level),
    onCheckedChange: (on) => refilter({levels: toggled(logs().levels, level, on)}),
  })
  return (
    <div class={SECTION}>
      <Suspense>
        <KeptCallout ui={props.ui} utils={props.utils} />
      </Suspense>
      <div
        role="toolbar"
        aria-label="Filters"
        class={FILTERS}
        onPointerDown={() => props.view.set('logs', 'opened', undefined)}
      >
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
          onChange={(source) => refilter({source})}
        />
        <props.ui.Select<Range>
          label="Time range"
          options={RANGES}
          value={logs().range}
          onChange={(range) => refilter({range})}
        />
        <props.ui.TextInput
          type="search"
          label="Search logs"
          placeholder="Search, then Enter"
          class="flex-1 min-w-40"
          value={logs().draft}
          onInput={(draft) => props.view.set('logs', 'draft', draft)}
          onSubmit={(text) => refilter({text: text.trim()})}
        />
        <span class="flex flex-wrap gap-x-3 gap-y-2 items-center">
          <props.ui.Switch
            label="Engine calls"
            checked={logs().engineCalls}
            onChange={(engineCalls) => refilter({engineCalls})}
          />
          <props.ui.Switch
            label="Live"
            checked={logs().live}
            onChange={(live) => props.view.set('logs', 'live', live)}
          />
        </span>
      </div>
      <Show when={tailFilters()} keyed>
        {(filters) => <LiveTail utils={props.utils} data={props.data} filters={filters} />}
      </Show>
      <Loaded ui={props.ui} what="logs">
        <LogList ui={props.ui} view={props.view} data={props.data} busy={pending()} />
      </Loaded>
    </div>
  )
}
