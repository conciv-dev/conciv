import {createMemo, Show, Suspense, type JSX} from 'solid-js'
import {omit} from 'es-toolkit'
import {useQuery} from '@conciv/client'
import type {InternalUi} from '@internal/frontend-app-api'
import {minDelay} from '@conciv/frontend-plugin-api'
import {sessionOptions, type DetailsDeps, type KindProps, type Navigation} from './details-deps.js'
import {DataList} from './data-list.js'
import {Details, DetailsSection, Fact, IdFact, LinkFact, type StatusPart, type Tone} from './details.js'
import {shortId} from './format.js'
import {Duration} from './numbers.js'
import type {LogRow} from './insights-data.js'
import {
  collapseRepeats,
  LEVEL_TONE,
  levelLabel,
  logColumns,
  readMessage,
  readMessageObject,
  sourceLabel,
  type LogEntry,
} from './log-rows.js'
import {Table} from './table.js'
import type {Target} from './view-state.js'

const AROUND_MS = 5_000

const AROUND_SHOWN = 10

const MONO_WRAPPED_VALUE = 'font-mono min-w-0 break-anywhere'

const SHOWN_KEYS: readonly string[] = [
  'action',
  'kind',
  'message',
  'msg',
  'url',
  'initiatorType',
  'durationMs',
  'transferSize',
  'status',
  'method',
  'name',
  'value',
  'rating',
  'toolCallId',
]

const RATING_TONE: Readonly<Record<string, Tone>> = {good: 'success', 'needs-improvement': 'warning', poor: 'danger'}

const EXACT_TIME = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  fractionalSecondDigits: 3,
  hourCycle: 'h23',
})

const BYTES: Intl.NumberFormatOptions = {style: 'unit', unit: 'byte', notation: 'compact', unitDisplay: 'narrow'}

function Vital(props: {ui: InternalUi; name: string | undefined; value: number}): JSX.Element {
  return (
    <Show when={props.name === 'CLS'} fallback={<Duration ui={props.ui} value={props.value} />}>
      <props.ui.FormatNumber value={props.value} maximumFractionDigits={3} />
    </Show>
  )
}

function readData(row: LogRow): Readonly<Record<string, unknown>> {
  return row.data ?? {}
}

function readText(data: Readonly<Record<string, unknown>>, key: string): string | undefined {
  const value = data[key]
  if (typeof value === 'string' && value !== '') return value
  if (typeof value === 'number') return String(value)
  return undefined
}

function readNumber(data: Readonly<Record<string, unknown>>, key: string): number | undefined {
  const value = data[key]
  return typeof value === 'number' ? value : undefined
}

function statusTone(status: number): Tone {
  if (status >= 500) return 'danger'
  if (status >= 400) return 'warning'
  return 'success'
}

function readExtraData(row: LogRow): Readonly<Record<string, unknown>> | undefined {
  const fromMessage = readMessageObject(row) ?? {}
  const merged = omit({...fromMessage, ...readData(row)}, [...SHOWN_KEYS])
  return Object.keys(merged).length > 0 ? merged : undefined
}

function quoted(text: string): string {
  return JSON.stringify(text)
}

function aroundWhere(row: LogRow): string {
  const time = Date.parse(row.timestamp)
  const since = new Date(time - AROUND_MS).toISOString()
  const until = new Date(time + AROUND_MS).toISOString()
  const window = `timestamp >= ${quoted(since)} && timestamp <= ${quoted(until)}`
  return row.source === null ? window : `${window} && source == ${quoted(row.source)}`
}

export function logTargets(entries: readonly LogEntry[]): Target[] {
  return entries.map((entry) => ({kind: 'log', row: entry.row, count: entry.count}))
}

export function RelatedLogs(props: {
  deps: DetailsDeps
  navigation: Navigation
  title: string
  where: string
  limit: number
  order?: (rows: readonly LogRow[]) => readonly LogRow[]
  current?: string
  empty?: JSX.Element
}): JSX.Element {
  const columns = createMemo(() => logColumns(props.deps.ui))
  const query = useQuery(() => {
    const options = props.deps.rpc.rows.queryOptions({
      input: {scope: {range: '7d'}, where: props.where, sort: 'desc', limit: props.limit},
    })
    return {...options, queryFn: (context: {signal: AbortSignal}) => minDelay(options.queryFn(context))}
  })
  const entries = createMemo(() => {
    const rows = query.data?.events ?? []
    return collapseRepeats(props.order === undefined ? rows : props.order(rows))
  })
  return (
    <Show when={entries().length > 0 || props.empty !== undefined}>
      <DetailsSection title={props.title}>
        <Show when={entries().length > 0} fallback={props.empty}>
          <Table
            ui={props.deps.ui}
            label={props.title}
            rows={entries()}
            readKey={(entry) => entry.row.id}
            columns={columns()}
            readCurrent={(entry) => entry.row.id === props.current}
            onRowClick={(entry) =>
              props.navigation.follow({kind: 'log', row: entry.row, count: entry.count}, logTargets(entries()))
            }
            rowHint="Opens the log details"
          />
        </Show>
      </DetailsSection>
    </Show>
  )
}

function SessionLink(props: {deps: DetailsDeps; navigation: Navigation; id: string}): JSX.Element {
  const session = useQuery(() => sessionOptions(props.deps.rpc, props.id))
  const text = () => (session.isSuccess ? session.data?.title : undefined) ?? shortId(props.id)
  return (
    <LinkFact
      ui={props.deps.ui}
      label="Session"
      text={text()}
      onOpen={() => props.navigation.follow({kind: 'session', id: props.id}, [])}
    />
  )
}

function RequestSection(props: {deps: DetailsDeps; row: LogRow}): JSX.Element {
  const data = () => readData(props.row)
  const url = () => props.row.path ?? readText(data(), 'url')
  const method = () => props.row.method ?? readText(data(), 'method')
  const status = () => props.row.status ?? readNumber(data(), 'status')
  const duration = () => props.row.durationMs ?? readNumber(data(), 'durationMs')
  const size = () => readNumber(data(), 'transferSize')
  return (
    <DetailsSection title="Request">
      <DataList.Root>
        <Show when={method()}>{(value) => <Fact label="Method">{value()}</Fact>}</Show>
        <Show when={url()}>
          {(value) => (
            <Fact label="URL">
              <span class={MONO_WRAPPED_VALUE}>{value()}</span>
            </Fact>
          )}
        </Show>
        <Show when={status()}>
          {(value) => (
            <Fact label="Status">
              <props.deps.ui.StatusDot tone={statusTone(value())} />
              <span class="tabular-nums">{value()}</span>
            </Fact>
          )}
        </Show>
        <Show when={duration()}>
          {(value) => (
            <Fact label="Duration">
              <span class="tabular-nums">
                <Duration ui={props.deps.ui} value={value()} />
              </span>
            </Fact>
          )}
        </Show>
        <Show when={readText(data(), 'initiatorType')}>{(value) => <Fact label="Initiator">{value()}</Fact>}</Show>
        <Show when={size()}>
          {(value) => (
            <Fact label="Size">
              <span class="tabular-nums">
                <props.deps.ui.FormatNumber value={value()} {...BYTES} />
              </span>
            </Fact>
          )}
        </Show>
      </DataList.Root>
    </DetailsSection>
  )
}

function VitalSection(props: {deps: DetailsDeps; row: LogRow}): JSX.Element {
  const data = () => readData(props.row)
  return (
    <DetailsSection title="Web vital">
      <DataList.Root>
        <Show when={readText(data(), 'name')}>{(value) => <Fact label="Metric">{value()}</Fact>}</Show>
        <Show when={readNumber(data(), 'value') !== undefined}>
          <Fact label="Value">
            <span class="tabular-nums">
              <Vital ui={props.deps.ui} name={readText(data(), 'name')} value={readNumber(data(), 'value') ?? 0} />
            </span>
          </Fact>
        </Show>
        <Show when={readText(data(), 'rating')}>
          {(rating) => (
            <Fact label="Rating">
              <props.deps.ui.StatusDot tone={RATING_TONE[rating()] ?? 'neutral'} />
              {rating()}
            </Fact>
          )}
        </Show>
        <Show when={readText(data(), 'url')}>
          {(value) => (
            <Fact label="Page">
              <span class={MONO_WRAPPED_VALUE}>{value()}</span>
            </Fact>
          )}
        </Show>
      </DataList.Root>
    </DetailsSection>
  )
}

function ErrorSection(props: {deps: DetailsDeps; error: string}): JSX.Element {
  const lines = () => props.error.split('\n')
  const stack = () => lines().slice(1).join('\n').trim()
  return (
    <DetailsSection title="Error">
      <props.deps.ui.Callout tone="danger" title={lines()[0] ?? props.error}>
        <Show when={stack()}>{(text) => <props.deps.ui.Code content={text()} language="text" />}</Show>
      </props.deps.ui.Callout>
    </DetailsSection>
  )
}

export function LogDetails(props: KindProps<'log'>): JSX.Element {
  const row = () => props.target.row
  const data = () => readData(row())
  const extra = createMemo(() => readExtraData(row()))
  const kind = () => readText(data(), 'kind')
  const isRequest = () => kind() === 'request' || row().method !== null || row().path !== null
  const status = (): StatusPart[] => [
    levelLabel(row().level),
    sourceLabel(row().source),
    {moment: row().timestamp},
    ...(props.target.count > 1 ? [{prefix: 'logged', count: props.target.count, one: 'time', other: 'times'}] : []),
  ]
  return (
    <Details
      ui={props.deps.ui}
      tone={LEVEL_TONE[row().level] ?? 'neutral'}
      status={status()}
      title={readMessage(row())}
      focusTitle={props.focusTitle}
      facts={
        <>
          <Fact label="Time">
            <span class="tabular-nums">{EXACT_TIME.format(new Date(row().timestamp))}</span>
          </Fact>
          <Show when={!isRequest() && row().durationMs}>
            {(duration) => (
              <Fact label="Duration">
                <span class="tabular-nums">
                  <Duration ui={props.deps.ui} value={duration()} />
                </span>
              </Fact>
            )}
          </Show>
          <Show when={row().service}>{(service) => <Fact label="Service">{service()}</Fact>}</Show>
          <Show when={row().environment}>{(environment) => <Fact label="Environment">{environment()}</Fact>}</Show>
          <Show when={row().sessionId}>
            {(id) => <SessionLink deps={props.deps} navigation={props.navigation} id={id()} />}
          </Show>
          <Show when={row().requestId}>{(id) => <IdFact ui={props.deps.ui} label="Request id" id={id()} />}</Show>
          <Show when={readText(data(), 'toolCallId')}>
            {(id) => <IdFact ui={props.deps.ui} label="Tool call" id={id()} />}
          </Show>
        </>
      }
    >
      <Show when={row().error}>{(error) => <ErrorSection deps={props.deps} error={error()} />}</Show>
      <Show when={isRequest()}>
        <RequestSection deps={props.deps} row={row()} />
      </Show>
      <Show when={kind() === 'vital'}>
        <VitalSection deps={props.deps} row={row()} />
      </Show>
      <Show when={extra()}>
        {(value) => (
          <DetailsSection
            title="Data"
            action={<props.deps.ui.CopyButton text={JSON.stringify(value(), null, 2)} label="Copy JSON" />}
          >
            <props.deps.ui.Json value={value()} />
          </DetailsSection>
        )}
      </Show>
      <Suspense fallback={<props.deps.ui.Loading title="Loading the logs around this one" />}>
        <RelatedLogs
          deps={props.deps}
          navigation={props.navigation}
          title="Around this time"
          where={aroundWhere(row())}
          limit={AROUND_SHOWN + 1}
          current={row().id}
        />
      </Suspense>
    </Details>
  )
}
