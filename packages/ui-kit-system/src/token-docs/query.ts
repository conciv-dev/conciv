import {neutralColors, shadows, statusColors, statusTextColors, theme} from '@internal/uno-preset/theme'

export type TokenRow = {name: string; value: string}

export type ColorRow = TokenRow & {utility: string}

export type ColorGroup = {utility: string; rows: ColorRow[]}

export type StatusRow = {status: string; cells: ColorRow[]}

const BOX_SHADOW = /^\[box-shadow:(?<value>.+)\]$/

function toRow(name: string, value: string): TokenRow {
  return {name, value}
}

function toRows(values: Record<string, string>, utility: string): TokenRow[] {
  return Object.entries(values).map(([key, value]) => toRow(`${utility}-${key}`, value))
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

function themeRows(values: Record<string, string>, utility: string, variable: string): TokenRow[] {
  return Object.keys(values).map((key) => toRow(`${utility}-${key}`, `var(--${variable}-${key})`))
}

export const shadowRows = [
  ...toRows(theme.shadow, 'shadow'),
  ...Object.entries(shadows).map(([name, value]) =>
    toRow(name, value.replace(BOX_SHADOW, '$<value>').replaceAll('_', ' ')),
  ),
]

export const radiusRows = themeRows(theme.radius, 'rounded', 'radius')
export const fontRows = themeRows(theme.font, 'font', 'font')
export const fontSizeRows = Object.entries(theme.text).map(([key, size]) => toRow(`text-${key}`, size.fontSize))
export const easeRows = themeRows(theme.ease, 'ease', 'ease')

export const normalDuration = '200ms'
