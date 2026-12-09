import {colorShortcuts, shadows, statusColors, theme} from '@internal/uno-preset/theme'
import {SKIN_ANCHOR_DOCS, TEXT_STEP_DOCS} from '../skin-contract.js'
import {TOKENS} from '../tokens.js'

export type TokenRow = {name: string; value: string; description: string | undefined; group: string | undefined}

export type ColorRow = TokenRow & {utility: string}

export type ColorGroup = {utility: string; rows: ColorRow[]}

export type StatusRow = {status: string; cells: ColorRow[]}

const DOCS: Record<string, {description: string}> = {...TOKENS, ...TEXT_STEP_DOCS}

const ANCHORS: Record<string, {group: string}> = SKIN_ANCHOR_DOCS

const VARIABLE = /^var\(--(?<name>[\w-]+)\)$/
const BOX_SHADOW = /^\[box-shadow:(?<value>.+)\]$/

function toRow(name: string, value: string): TokenRow {
  const variable = VARIABLE.exec(value)?.groups?.name
  if (variable === undefined) return {name, value, description: undefined, group: undefined}
  return {name, value, description: DOCS[variable]?.description, group: ANCHORS[variable]?.group}
}

function toRows(values: Record<string, string>, utility: string): TokenRow[] {
  return Object.entries(values).map(([key, value]) => toRow(`${utility}-${key}`, value))
}

const shortcutColors = Object.entries(colorShortcuts).flatMap(([name, value]): ColorRow[] => {
  const utility = name.slice(0, name.indexOf('-'))
  const prefix = `${utility}-$`
  return value.startsWith(prefix) ? [{utility, ...toRow(name, `var(--${value.slice(prefix.length)})`)}] : []
})

function readSubject(row: ColorRow): string {
  return row.name.slice(row.utility.length + 1)
}

const statuses = Object.keys(statusColors)

const roleColors = shortcutColors.filter((row) => !statuses.includes(readSubject(row)))

export const colorGroups: ColorGroup[] = [...new Set(roleColors.map((row) => row.utility))].map((utility) => ({
  utility,
  rows: roleColors.filter((row) => row.utility === utility),
}))

const statusRows: StatusRow[] = Object.entries(statusColors).map(([status, steps]) => ({
  status,
  cells: [
    ...Object.entries(steps).map(([step, value]): ColorRow => ({
      utility: 'bg',
      ...toRow(step === 'DEFAULT' ? `bg-${status}` : `bg-${status}-${step}`, value),
    })),
    ...shortcutColors.filter((row) => readSubject(row) === status),
  ],
}))

const [firstStatus] = statusRows

export const statusMatrix = {
  columns: firstStatus ? firstStatus.cells.map((cell) => cell.name.replace(firstStatus.status, '*')) : [],
  rows: statusRows,
}

export const shadowRows = Object.entries(shadows).map(([name, value]) =>
  toRow(name, value.replace(BOX_SHADOW, '$<value>').replaceAll('_', ' ')),
)

export const radiusRows = toRows(theme.radius, 'rounded')
export const fontRows = toRows(theme.font, 'font')
export const fontSizeRows = Object.entries(theme.text).map(([key, size]) => toRow(`text-${key}`, size.fontSize))
export const easeRows = toRows(theme.ease, 'ease')
export const durationRows = toRows(theme.duration, 'duration')

export const normalDuration = theme.duration['chat-normal']
export const defaultEase = theme.ease.chat
