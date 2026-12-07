import {createMemo, onCleanup, Show, Suspense, untrack, type JSX} from 'solid-js'
import {isEqual} from 'es-toolkit'
import {IR} from '@tanstack/db'
import {eq, ilike, inArray, useLiveQuery} from '@tanstack/solid-db'
import {useMutation, useQuery, useQueryClient, type QueryUtils} from '@conciv/client'
import type {UiMenuCheckbox} from '@conciv/frontend-plugin-api'
import type {EventLevel, LogsTailInput} from '@conciv/protocol'
import type {InternalUi} from '@internal/frontend-app-api'
import {DetailsDrawer, openDetails} from './details-drawer.js'
import {countLabel, RANGES, rangeLabel} from './format.js'
import type {Range} from './rpc.js'
import type {InsightsData} from './insights-data.js'
import {FILTERS, Loaded, NoRows, SECTION, type SectionProps} from './loaded.js'
import {logTargets} from './log-details.js'
import {collapseRepeats, levelLabel, logColumns, sourceLabel} from './log-rows.js'
import {logsWhere} from './logs-where.js'
import {Table} from './table.js'
import {
  DEFAULT_FILTERS,
  EVENT_LEVELS,
  toggled,
  useRefilter,
  type LogFilters,
  type LogSourceChoice,
  type View,
} from './view-state.js'

const SHOWN = 200

const SOURCE_OPTIONS: readonly {value: LogSourceChoice; label: string}[] = [
  {value: 'all', label: 'All sources'},
  {value: 'engine', label: 'Engine'},
  {value: 'client', label: 'Widget'},
]

const LIST = new Intl.ListFormat(undefined, {type: 'disjunction'})

function filterNames(filters: LogFilters): string[] {
  const defaults = DEFAULT_FILTERS.logs
  return [
    filters.levels.length > 0 ? LIST.format(filters.levels.map(levelLabel)) : '',
    filters.source === defaults.source ? '' : sourceLabel(filters.source),
    filters.service === '' ? '' : `service ${filters.service}`,
    filters.text === '' ? '' : `“${filters.text}”`,
    filters.range === defaults.range ? '' : rangeLabel(filters.range),
    filters.plumbing ? 'engine & dev server shown' : '',
  ].filter((name) => name !== '')
}

function readFilters(view: View): LogFilters {
  const applied = view.state.applied.logs
  return {
    levels: [...applied.levels],
    source: applied.source,
    service: applied.service,
    text: applied.text,
    range: applied.range,
    plumbing: applied.plumbing,
  }
}

function LogList(props: SectionProps & {busy: boolean; onClear: () => void}): JSX.Element {
  const columns = createMemo(() => logColumns(props.ui))
  const filters = createMemo(() => readFilters(props.view), undefined, {equals: isEqual})
  const rows = useLiveQuery((q) => {
    const {levels: chosen, range, plumbing, source, service, text} = filters()
    const levels = [...chosen]
    const base = q.from({log: props.data.logs(range, plumbing)})
    const leveled = levels.length > 0 ? base.where(({log}) => inArray(log.level, levels)) : base
    const sourced = source === 'all' ? leveled : leveled.where(({log}) => eq(log.source, source))
    const serviced = service === '' ? sourced : sourced.where(({log}) => eq(log.service, service))
    const searched = text === '' ? serviced : serviced.where(({log}) => ilike(log.message, `%${text}%`))
    return searched
      .orderBy(({log}) => log.timestamp, {direction: 'desc', stringSort: 'lexical'})
      .orderBy(({log}) => log.id, {direction: 'desc', stringSort: 'lexical'})
      .limit(SHOWN)
  })
  const entries = createMemo(() => collapseRepeats(rows()))
  return (
    <Show
      when={rows().length > 0}
      fallback={
        <NoRows
          ui={props.ui}
          what="logs"
          icon="file-text"
          range={props.view.state.chosen.logs.range}
          fills="Logs appear here as the widget and the engine write them."
          filters={filterNames(props.view.state.chosen.logs)}
          onClear={props.onClear}
        />
      }
    >
      <Table
        ui={props.ui}
        label="Logs"
        rows={entries()}
        readKey={(entry) => `${entry.row.id}|${entry.count}`}
        columns={columns()}
        busy={props.busy}
        onRowClick={(entry) =>
          openDetails(props.view, 'logs', {kind: 'log', row: entry.row, count: entry.count}, logTargets(entries()))
        }
        rowHint="Opens the log details"
      />
    </Show>
  )
}

function readTailWhere(filters: LogFilters): IR.BasicExpression<boolean> | undefined {
  const text = new IR.Func<boolean>('ilike', [new IR.PropRef(['message']), new IR.Value(`%${filters.text}%`)])
  const service = new IR.Func<boolean>('eq', [new IR.PropRef(['service']), new IR.Value(filters.service)])
  const conditions = [filters.text === '' ? undefined : text, filters.service === '' ? undefined : service].filter(
    (condition) => condition !== undefined,
  )
  if (conditions.length < 2) return conditions[0]
  return new IR.Func<boolean>('and', conditions)
}

function readTailInput(filters: LogFilters): LogsTailInput {
  return {
    level: filters.levels.length > 0 ? [...filters.levels] : undefined,
    source: filters.source === 'all' ? undefined : filters.source,
    where: logsWhere(readTailWhere(filters), filters.plumbing),
  }
}

async function followTail(
  utils: QueryUtils,
  data: InsightsData,
  filters: LogFilters,
  signal: AbortSignal,
): Promise<void> {
  const events = await utils.logs.tail.call(readTailInput(filters), {signal})
  const collection = data.logs(filters.range, filters.plumbing)
  for await (const event of events) await collection.utils.writeUpsert(event)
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

function RedactSwitch(props: {ui: InternalUi; utils: () => QueryUtils}): JSX.Element {
  const queryClient = useQueryClient()
  const levels = useQuery(() => props.utils().logs.level.liveOptions())
  const setRedact = useMutation(() => ({
    ...props.utils().logs.setRedact.mutationOptions(),
    onSuccess: () => queryClient.invalidateQueries({queryKey: props.utils().logs.key()}),
  }))
  return (
    <props.ui.Switch
      label="Redact"
      checked={levels.data?.redact ?? false}
      onChange={(redact) => setRedact.mutate({redact})}
    />
  )
}

export function LogsSection(props: SectionProps): JSX.Element {
  const chosen = () => props.view.state.chosen.logs
  const {pending, refilter} = useRefilter(() => props.view)
  const tailFilters = createMemo(() => (props.view.state.logs.live ? readFilters(props.view) : undefined))
  const clear = (): void => {
    refilter('logs', DEFAULT_FILTERS.logs)
    props.view.set('logs', 'draft', '')
  }
  const levelItem = (level: EventLevel): UiMenuCheckbox => ({
    type: 'checkbox',
    closeOnSelect: false,
    label: levelLabel(level),
    checked: chosen().levels.includes(level),
    onCheckedChange: (on) => refilter('logs', {levels: toggled(chosen().levels, level, on)}),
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
        onPointerDown={() => props.view.set('details', 'logs', [])}
      >
        <props.ui.Menu
          label={chosen().levels.length === 0 ? 'Level' : countLabel(chosen().levels.length, 'level', 'levels')}
          trigger="button"
          icon="list-filter"
          placement="bottom-start"
          items={EVENT_LEVELS.map(levelItem)}
        />
        <props.ui.Select
          label="Source"
          options={SOURCE_OPTIONS}
          value={chosen().source}
          onChange={(source) => refilter('logs', {source})}
        />
        <props.ui.Select<Range>
          label="Time range"
          options={RANGES}
          value={chosen().range}
          onChange={(range) => refilter('logs', {range})}
        />
        <Show when={chosen().service}>
          {(service) => (
            <props.ui.Button size="small" variant="neutral" icon="x" onClick={() => refilter('logs', {service: ''})}>
              {`Service: ${service()}`}
            </props.ui.Button>
          )}
        </Show>
        <props.ui.TextInput
          type="search"
          label="Search logs"
          placeholder="Search, then Enter"
          class="flex-1 min-w-40"
          value={props.view.state.logs.draft}
          onInput={(draft) => props.view.set('logs', 'draft', draft)}
          onSubmit={(text) => refilter('logs', {text: text.trim()})}
        />
        <span class="flex flex-wrap gap-x-3 gap-y-2 items-center">
          <props.ui.Switch
            label="Engine & dev server"
            checked={chosen().plumbing}
            onChange={(plumbing) => refilter('logs', {plumbing})}
          />
          <Suspense>
            <RedactSwitch ui={props.ui} utils={props.utils} />
          </Suspense>
          <props.ui.Switch
            label="Live"
            checked={props.view.state.logs.live}
            onChange={(live) => props.view.set('logs', 'live', live)}
          />
        </span>
      </div>
      <Show when={tailFilters()} keyed>
        {(filters) => <LiveTail utils={props.utils} data={props.data} filters={filters} />}
      </Show>
      <DetailsDrawer deps={props} section="logs">
        <Loaded ui={props.ui} what="logs">
          <LogList {...props} busy={pending()} onClear={clear} />
        </Loaded>
      </DetailsDrawer>
    </div>
  )
}
