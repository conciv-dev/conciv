import pc from 'picocolors'
import {unzip} from 'es-toolkit'
import type {LogEvent, LogsAttributesOutput, LogsQueryOutput} from '@conciv/protocol'
import {readableOutput, type CliOutcome, type JsonOutcome} from './envelope.js'

type Paint = (text: string) => string

const LEVEL_PAINT: Partial<Record<string, Paint>> = {
  fatal: pc.red,
  error: pc.red,
  warn: pc.yellow,
  info: pc.cyan,
  debug: pc.dim,
  trace: pc.dim,
}

const FALLBACK_WIDTH = 120

const NO_MATCH = 'no stored event matches'

function unpainted(text: string): string {
  return text
}

const GAP = '  '

function cut(text: string, width: number): string {
  if (text.length <= width) return text
  return `${text.slice(0, Math.max(0, width - 1))}…`
}

function valueText(value: unknown): string {
  return typeof value === 'string' ? value : JSON.stringify(value)
}

function detailText(event: LogEvent): string {
  const columns = {status: event.status, durationMs: event.durationMs, path: event.path, error: event.error}
  return [...Object.entries(columns), ...Object.entries(event.data ?? {})]
    .filter(([, value]) => value !== null)
    .map(([key, value]) => `${key}=${valueText(value)}`)
    .join(' ')
}

function rowLine(event: LogEvent, serviceWidth: number, width: number): string {
  const time = event.timestamp.slice(5, 19).replace('T', ' ')
  const level = event.level.padEnd(5)
  const service = event.service.padEnd(serviceWidth)
  const message = event.message ?? ''
  const detail = detailText(event)
  const room = width - [time, level, service, ''].join(GAP).length
  const tail = cut(detail.length === 0 ? message : `${message}${GAP}${detail}`, room)
  const paint = LEVEL_PAINT[event.level] ?? unpainted
  return [time, paint(level), service, tail.slice(0, message.length) + pc.dim(tail.slice(message.length))].join(GAP)
}

function table(header: string[], rows: string[][], width: number): string[] {
  const widths = unzip([header, ...rows]).map((column) => Math.max(...column.map((cell) => cell.length)))
  const line = (row: string[]) =>
    cut(row.map((cell, index) => (index === row.length - 1 ? cell : cell.padEnd(widths[index] ?? 0))).join(GAP), width)
  return [pc.dim(line(header)), ...rows.map(line)]
}

function rowsView(events: LogEvent[], width: number): string[] {
  const serviceWidth = Math.max(7, ...events.map((event) => event.service.length))
  const header = ['time (UTC)'.padEnd(14), 'level', 'service'.padEnd(serviceWidth), 'message'].join(GAP)
  return [pc.dim(cut(header, width)), ...events.map((event) => rowLine(event, serviceWidth, width))]
}

function groupsView(groups: LogsQueryOutput['groups'], width: number): string[] {
  const keys = Object.keys(groups[0]?.keys ?? {})
  const bucketed = groups.some((group) => group.bucket !== null)
  const header = [...keys, ...(bucketed ? ['bucket'] : []), 'count']
  const rows = groups.map((group) => [
    ...keys.map((key) => valueText(group.keys[key] ?? null)),
    ...(bucketed ? [group.bucket ?? ''] : []),
    String(group.count),
  ])
  return table(header, rows, width)
}

function queryBody(answer: LogsQueryOutput, width: number): string[] {
  if (answer.groups.length > 0) return groupsView(answer.groups, width)
  if (answer.events.length > 0) return rowsView(answer.events, width)
  return [pc.dim(NO_MATCH)]
}

export function renderQuery(answer: LogsQueryOutput, width: number = FALLBACK_WIDTH): string {
  const footer = answer.next === null ? [] : [pc.dim(`more: add --cursor ${answer.next}`)]
  return `${[...queryBody(answer, width), ...footer].join('\n')}\n`
}

function fieldsBody(answer: LogsAttributesOutput, width: number): string[] {
  if (answer.values.length > 0)
    return table(
      ['value', 'count'],
      answer.values.map((entry) => [valueText(entry.value), String(entry.count)]),
      width,
    )
  if (answer.keys.length > 0)
    return table(
      ['field', 'count'],
      answer.keys.map((entry) => [entry.key, String(entry.count)]),
      width,
    )
  return [pc.dim(NO_MATCH)]
}

export function renderFields(answer: LogsAttributesOutput, width: number = FALLBACK_WIDTH): string {
  return `${fieldsBody(answer, width).join('\n')}\n`
}

export async function present<Answer>(
  json: boolean,
  pending: Promise<JsonOutcome<Answer>>,
  render: (answer: Answer, width: number) => string,
): Promise<CliOutcome> {
  if (!readableOutput(json)) return pending
  const outcome = await pending
  process.stdout.write(render(outcome.data, process.stdout.columns))
  return {report: 'none', code: 0}
}
