import {presetConciv} from '@internal/uno-preset'
import {TEXT_STEP_DOCS} from '../skin-contract.js'
import {TOKENS} from '../tokens.js'

export type TokenRow = {name: string; value: string; description: string | undefined}

export type ColorGroup = {utility: string; rows: TokenRow[]}

const preset = presetConciv()

const DOCS: Record<string, {description: string}> = {...TOKENS, ...TEXT_STEP_DOCS}

const VARIABLE = /^var\(--(?<name>[\w-]+)\)$/
const COLOR_SHORTCUT = /^(?<utility>[a-z]+)-\$(?<variable>[\w-]+)$/
const BOX_SHADOW = /^\[box-shadow:(?<value>.+)\]$/

function describeValue(value: string): string | undefined {
  const name = VARIABLE.exec(value)?.groups?.name
  return name === undefined ? undefined : DOCS[name]?.description
}

function toRow(name: string, value: string): TokenRow {
  return {name, value, description: describeValue(value)}
}

function readEntries(value: unknown): [string, unknown][] {
  return typeof value === 'object' && value !== null ? Object.entries(value) : []
}

function readThemeSection(section: string): [string, unknown][] {
  return readEntries(readEntries(preset.theme).find(([key]) => key === section)?.[1])
}

function readCssValue(value: unknown): unknown {
  return typeof value === 'string' ? value : readEntries(value).find(([key]) => key === 'fontSize')?.[1]
}

function readThemeRows(section: string, utility: string): TokenRow[] {
  return readThemeSection(section).flatMap(([key, value]) => {
    const css = readCssValue(value)
    return typeof css === 'string' ? [toRow(`${utility}-${key}`, css)] : []
  })
}

const shortcuts = (Array.isArray(preset.shortcuts) ? [] : Object.entries(preset.shortcuts ?? {})).flatMap(
  ([name, value]): [string, string][] => (typeof value === 'string' ? [[name, value]] : []),
)

const shortcutColors = shortcuts.flatMap(([name, value]) => {
  const {utility = '', variable = ''} = COLOR_SHORTCUT.exec(value)?.groups ?? {}
  return variable && name.startsWith(`${utility}-`) ? [{utility, row: toRow(name, `var(--${variable})`)}] : []
})

const statusColors = readThemeSection('colors').flatMap(([status, steps]) =>
  readEntries(steps).flatMap(([step, value]) =>
    typeof value === 'string'
      ? [{utility: 'bg', row: toRow(step === 'DEFAULT' ? `bg-${status}` : `bg-${status}-${step}`, value)}]
      : [],
  ),
)

const colors = [...shortcutColors, ...statusColors]

export const colorGroups: ColorGroup[] = [...new Set(colors.map((color) => color.utility))].map((utility) => ({
  utility,
  rows: colors.filter((color) => color.utility === utility).map((color) => color.row),
}))

export const shadowRows = shortcuts.flatMap(([name, value]) => {
  const shadow = BOX_SHADOW.exec(value)?.groups?.value
  return name.startsWith('shadow-') && shadow !== undefined ? [toRow(name, shadow.replaceAll('_', ' '))] : []
})

export const radiusRows = readThemeRows('radius', 'rounded')
export const fontRows = readThemeRows('font', 'font')
export const fontSizeRows = readThemeRows('text', 'text')
export const easeRows = readThemeRows('ease', 'ease')
export const durationRows = readThemeRows('duration', 'duration')
