import {neutralColors, shadows, statusColors, statusTextColors, text, theme} from '@internal/uno-preset/theme'
import {SKIN_ANCHOR_DOCS, TEXT_STEP_DOCS, type AnchorDoc} from '../skin-contract.js'
import {TOKENS} from '../tokens.js'

export type TokenRow = {name: string; value: string; description: string | undefined; group: string | undefined}

export type ColorRow = TokenRow & {utility: string}

export type ColorGroup = {utility: string; rows: ColorRow[]}

export type StatusRow = {status: string; cells: ColorRow[]}

const DOCS: Record<string, {description: string}> = {...TOKENS, ...TEXT_STEP_DOCS}

const ANCHORS: Record<string, AnchorDoc> = SKIN_ANCHOR_DOCS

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

function themeRows(values: Record<string, string>, utility: string, anchor: string): TokenRow[] {
  return Object.entries(values).map(([key, value]) => {
    const doc = ANCHORS[`${anchor}-${key}`]
    return {name: `${utility}-${key}`, value, description: doc?.description, group: doc?.group}
  })
}

function colorRow(utility: string, name: string, variable: string): ColorRow {
  return {utility, ...toRow(`${utility}-${name}`, `var(--${variable})`)}
}

export const colorGroups: ColorGroup[] = Object.entries(neutralColors).map(([utility, names]) => ({
  utility,
  rows: Object.entries(names).map(([name, variable]) => colorRow(utility, name, variable)),
}))

function statusTextCells(status: string): ColorRow[] {
  return Object.entries(statusTextColors).flatMap(([name, variable]) =>
    name === status ? [colorRow('color', name, variable)] : [],
  )
}

const statusRows: StatusRow[] = Object.entries(statusColors).map(([status, steps]) => ({
  status,
  cells: [
    ...Object.entries(steps).map(([step, value]): ColorRow => ({
      utility: 'bg',
      ...toRow(step === 'DEFAULT' ? `bg-${status}` : `bg-${status}-${step}`, value),
    })),
    ...statusTextCells(status),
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

export const radiusRows = themeRows(theme.radius, 'rounded', 'radius')
export const fontRows = themeRows(theme.font, 'font', 'font')
export const fontSizeRows = Object.entries(text).map(([key, size]) => toRow(`text-${key}`, size.fontSize))
export const easeRows = toRows(theme.ease, 'ease')
