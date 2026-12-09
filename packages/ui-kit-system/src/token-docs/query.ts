import {colorShortcuts, shadows, statusColors, theme} from '@internal/uno-preset/theme'
import {TEXT_STEP_DOCS} from '../skin-contract.js'
import {TOKENS} from '../tokens.js'

export type TokenRow = {name: string; value: string; description: string | undefined}

export type ColorGroup = {utility: string; rows: TokenRow[]}

const DOCS: Record<string, {description: string}> = {...TOKENS, ...TEXT_STEP_DOCS}

const VARIABLE = /^var\(--(?<name>[\w-]+)\)$/
const BOX_SHADOW = /^\[box-shadow:(?<value>.+)\]$/

function describeValue(value: string): string | undefined {
  const name = VARIABLE.exec(value)?.groups?.name
  return name === undefined ? undefined : DOCS[name]?.description
}

function toRow(name: string, value: string): TokenRow {
  return {name, value, description: describeValue(value)}
}

function toRows(values: Record<string, string>, utility: string): TokenRow[] {
  return Object.entries(values).map(([key, value]) => toRow(`${utility}-${key}`, value))
}

const shortcutColors = Object.entries(colorShortcuts).flatMap(([name, value]) => {
  const utility = name.slice(0, name.indexOf('-'))
  const prefix = `${utility}-$`
  return value.startsWith(prefix) ? [{utility, row: toRow(name, `var(--${value.slice(prefix.length)})`)}] : []
})

const statusRows = Object.entries(statusColors).flatMap(([status, steps]) =>
  Object.entries(steps).map(([step, value]) => ({
    utility: 'bg',
    row: toRow(step === 'DEFAULT' ? `bg-${status}` : `bg-${status}-${step}`, value),
  })),
)

const colors = [...shortcutColors, ...statusRows]

export const colorGroups: ColorGroup[] = [...new Set(colors.map((color) => color.utility))].map((utility) => ({
  utility,
  rows: colors.filter((color) => color.utility === utility).map((color) => color.row),
}))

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
