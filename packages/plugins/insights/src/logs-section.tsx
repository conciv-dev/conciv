import {createMemo, For, Show, type JSX} from 'solid-js'
import {uniqBy} from 'es-toolkit'
import {useQuery, type ConcivClient} from '@conciv/client'
import type {UiMenuCheckbox} from '@conciv/frontend-plugin-api'
import type {InternalUi} from '@internal/frontend-app-api'
import {RANGES, parseData, rangeStart, shortId, type Range} from './format.js'
import {Empty, FILTERS, LIST, Loaded, META, ROW, type SectionProps} from './loaded.js'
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
  return source ?? 'Unknown source'
}

function sourceFilter(choice: LogSourceChoice): 'engine' | 'client' | undefined {
  if (choice === 'all') return undefined
  return choice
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
  return fields.flatMap((field) => (field.value === null ? [] : [{label: field.label, value: String(field.value)}]))
}

function LogEntry(props: {ui: InternalUi; row: LogRow}): JSX.Element {
  const data = createMemo(() => parseData(props.row.data))
  return (
    <li class={ROW}>
      <div class={META}>
        <props.ui.StatusDot tone={LEVEL_TONE[props.row.level] ?? 'neutral'} />
        <span class="text-chat-text-2 font-chat-mono">{LEVEL_LABEL[props.row.level] ?? props.row.level}</span>
        <span>{sourceLabel(props.row.source)}</span>
        <Show when={props.row.sessionId}>{(id) => <span class="font-chat-mono">{shortId(id())}</span>}</Show>
        <span class="ms-auto shrink-0 tabular-nums">
          <props.ui.RelativeTime value={new Date(props.row.timestamp)} />
        </span>
      </div>
      <props.ui.Collapsible trigger={props.row.message ?? props.row.error ?? 'No message'}>
        <div class="pt-1 flex flex-col gap-2 min-w-0">
          <dl class="text-chat-xs gap-x-3 gap-y-0.5 grid grid-cols-[auto_1fr] min-w-0">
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
      </props.ui.Collapsible>
    </li>
  )
}

function LogList(props: {ui: InternalUi; rows: readonly LogRow[]}): JSX.Element {
  return (
    <Show when={props.rows.length > 0} fallback={<Empty>No logs match these filters.</Empty>}>
      <ul aria-label="Logs" class={LIST}>
        <For each={props.rows}>{(row) => <LogEntry ui={props.ui} row={row} />}</For>
      </ul>
    </Show>
  )
}

function LiveLogList(props: SectionProps & {view: View; stored: readonly LogRow[]}): JSX.Element {
  const tail = useQuery(() => ({
    ...props.utils().logs.tail.streamedOptions({
      input: {
        level: props.view.state.logs.levels.length > 0 ? [...props.view.state.logs.levels] : undefined,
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
  const levels = useQuery(() => props.utils().logs.level.liveOptions())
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
          <span>
            To keep them, run <code class="font-chat-mono">conciv logs level info</code>.
          </span>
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
        level: logs().levels.length > 0 ? [...logs().levels] : undefined,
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
    <div class="flex flex-col gap-3 min-w-0">
      <KeptCallout ui={props.ui} utils={props.utils} />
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
        <props.ui.Switch
          label="Live"
          description="Adds new logs as they arrive"
          checked={logs().live}
          onChange={(live) => props.view.set('logs', 'live', live)}
        />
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
