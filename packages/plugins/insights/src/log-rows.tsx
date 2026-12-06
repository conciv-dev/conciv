import {Show} from 'solid-js'
import {groupBy, isPlainObject} from 'es-toolkit'
import type {InternalUi} from '@internal/frontend-app-api'
import type {Tone} from './details.js'
import {countLabel, parseMessageJson, shortId} from './format.js'
import {Count} from './numbers.js'
import type {LogRow} from './insights-data.js'
import type {Column} from './table.js'

export type LogEntry = {readonly row: LogRow; readonly count: number}

export const LEVEL_TONE: Readonly<Record<string, Tone>> = {warn: 'warning', error: 'danger', fatal: 'danger'}

export const LEVEL_LABEL: Readonly<Record<string, string>> = {
  trace: 'Trace',
  debug: 'Debug',
  info: 'Info',
  warn: 'Warn',
  error: 'Error',
  fatal: 'Fatal',
}

export function levelLabel(level: string): string {
  return LEVEL_LABEL[level] ?? level
}

export function sourceLabel(source: string | null): string {
  if (source === 'client') return 'Widget'
  if (source === 'engine') return 'Engine'
  return source ?? ''
}

export function readMessageObject(row: LogRow): Readonly<Record<string, unknown>> | undefined {
  const text = row.message ?? ''
  if (!text.startsWith('{')) return undefined
  const parsed = parseMessageJson(text)
  return isPlainObject(parsed) && typeof parsed.msg === 'string' ? parsed : undefined
}

const MESSAGE_FIELD = /^\{"msg":("(?:[^"\\]|\\.)*")/

export function readMessage(row: LogRow): string {
  const text = row.message ?? row.error ?? ''
  const quoted = MESSAGE_FIELD.exec(text)?.[1]
  const msg = readMessageObject(row)?.msg ?? (quoted === undefined ? undefined : parseMessageJson(quoted))
  return typeof msg === 'string' ? msg : text
}

function readRepeatKey(row: LogRow): string {
  return JSON.stringify([Math.floor(Date.parse(row.timestamp) / 1000), row.level, row.source, readMessage(row)])
}

export function collapseRepeats(rows: readonly LogRow[]): LogEntry[] {
  return Object.values(groupBy(rows, readRepeatKey)).flatMap(([row, ...repeats]) =>
    row === undefined ? [] : [{row, count: repeats.length + 1}],
  )
}

export function logColumns(ui: InternalUi): Column<LogEntry>[] {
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
          {levelLabel(entry.row.level)}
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
            <span class="text-chat-text-3" aria-hidden="true">
              {' ×'}
              <Count ui={ui} value={entry.count} />
            </span>
            <span class="sr-only">{`(${countLabel(entry.count, 'time', 'times')})`}</span>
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
