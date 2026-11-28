export * as PageMachine from './page-machine.js'
import {uniq} from 'es-toolkit'
import {ColorMachine} from '../geometry/color-machine.js'
import type {Measured, Thrown} from '../model/live.js'
import {CascadeMachine} from './cascade-machine.js'
import {LiveMachine} from './live-machine.js'
import type {RawPage, RawRule, RawSheet, RawThrown} from './raw.js'

const OVERLAY_FALLBACK = 'the dev server shows an error overlay'
const BENIGN = ['ResizeObserver loop completed with undelivered notifications.']
const FRAME_START = 'at '
const CALL_OPEN = ' ('
const PLACE_SEPARATOR = ':'
const SEPARATORS = [':', '<', '>', '=', ',']
const WIDTH = 'width'
const PX = 'px'
const EM = 'em'

export type Assembled = {
  readonly measured: Omit<Measured, 'image' | 'sheets'>
  readonly stamps: readonly LiveMachine.InstanceStamp[]
  readonly sheetsText: string
}

export function cascadePlan(sheets: readonly RawSheet[]): CascadeMachine.Plan {
  return CascadeMachine.plan(CascadeMachine.scan(sheets))
}

export function assemble(input: {
  page: RawPage
  sheets: readonly RawSheet[]
  plan: CascadeMachine.Plan
  now: number
  glyphHalo: number
}): Assembled {
  const {page} = input
  const size = {width: page.width, height: page.height}
  const tree = LiveMachine.liveTree({root: page.root, plan: input.plan, size, glyphHalo: input.glyphHalo})
  return {
    measured: {
      width: page.width,
      height: page.height,
      route: page.route,
      root: tree.root,
      overflowX: page.scrollWidth > page.innerWidth,
      scrollHeight: pageHeight(page),
      queries: queryWidths(input.sheets, page.rootFontSize),
      scheme: page.dark ? 'dark' : 'light',
      masks: page.canvases.map((canvas) => LiveMachine.clipped(canvas, size)).filter((box) => box.w > 0 && box.h > 0),
      pageError: overlayLine(page.overlay),
      fontsLoading: page.fontsLoading,
      thrown: lastThrown(page.errors, input.now),
      blank: page.bodyChildren === 0,
    },
    stamps: tree.stamps,
    sheetsText: input.sheets.map((sheet) => sheet.text).join('\n'),
  }
}

function pageHeight(page: RawPage): number {
  const edges = page.edges.flatMap((edge) =>
    edge.marginBottom > 0 && !edge.fixed ? [edge.bottom + edge.marginBottom] : [],
  )
  return Math.round(Math.max(page.bodyHeight, ...edges))
}

function overlayLine(overlay: string | null): string | null {
  if (overlay === null) return null
  return (
    overlay
      .split('\n')
      .map((line) => line.trim())
      .find((line) => line !== '') ?? OVERLAY_FALLBACK
  )
}

function lastThrown(errors: readonly RawThrown[], now: number): Thrown | null {
  const last = errors.findLast((error) => !BENIGN.includes(error.message.trim()))
  if (last === undefined) return null
  const [first = '', ...rest] = (last.stack === '' ? last.message : last.stack).split('\n')
  return {message: first.trim(), frames: rest.flatMap(stackFrame), ago: Math.max(0, now - last.at)}
}

function stackFrame(line: string): Thrown['frames'][number][] {
  const trimmed = line.trim()
  if (!trimmed.startsWith(FRAME_START)) return []
  const body = trimmed.slice(FRAME_START.length)
  const open = body.lastIndexOf(CALL_OPEN)
  const name = open < 0 ? null : body.slice(0, open)
  const place = open < 0 ? body : body.slice(open + CALL_OPEN.length, -1)
  const columnAt = place.lastIndexOf(PLACE_SEPARATOR)
  const lineAt = place.lastIndexOf(PLACE_SEPARATOR, columnAt - 1)
  if (lineAt < 0) return []
  const frame = {
    file: place.slice(0, lineAt),
    line: Number(place.slice(lineAt + 1, columnAt)),
    column: Number(place.slice(columnAt + 1)),
    name,
  }
  const valid =
    URL.canParse(frame.file) && Number.isInteger(frame.line) && frame.line > 0 && Number.isInteger(frame.column)
  return valid ? [frame] : []
}

function queryWidths(sheets: readonly RawSheet[], rem: number): number[] {
  const widths = sheets.flatMap((sheet) => sheet.rules.flatMap((rule) => ruleWidths(rule, rem)))
  return uniq(widths).toSorted((a, b) => a - b)
}

function ruleWidths(rule: RawRule, rem: number): number[] {
  switch (rule.kind) {
    case 'media':
    case 'supports':
    case 'container':
      return [...conditionWidths(rule.condition, rem), ...rule.rules.flatMap((inner) => ruleWidths(inner, rem))]
    case 'style':
    case 'layer':
      return rule.rules.flatMap((inner) => ruleWidths(inner, rem))
    case 'import':
      return (rule.rules ?? []).flatMap((inner) => ruleWidths(inner, rem))
    case 'layers':
    case 'nested':
      return []
  }
}

function conditionWidths(condition: string, rem: number): number[] {
  return condition.split('(').flatMap((part) => {
    const feature = part.split(')')[0] ?? ''
    if (!feature.includes(WIDTH)) return []
    const spaced = SEPARATORS.reduce((text, separator) => text.replaceAll(separator, ' '), feature)
    return spaced.split(' ').flatMap((token) => lengthPx(token.trim(), rem))
  })
}

function lengthPx(token: string, rem: number): number[] {
  const value = Number.parseFloat(token)
  if (!Number.isFinite(value)) return []
  if (token.endsWith(PX)) return [Math.round(value)]
  return token.endsWith(EM) && rem > 0 ? [Math.round(value * rem)] : []
}

export function screenHeight(
  screens: readonly {readonly from: number; readonly height: number}[],
  size: LiveMachine.Size,
): number {
  const screen = screens.findLast((entry) => entry.from <= size.width)
  return Math.min(size.height, screen?.height ?? size.height)
}

export function shotSize(node: {readonly width: number; readonly height: number; readonly scale: number}) {
  return {
    width: Math.max(1, Math.round(node.width * node.scale)),
    height: Math.max(1, Math.round(node.height * node.scale)),
  }
}

export function endless(timing: {readonly iterations: number; readonly duration: unknown} | null): boolean {
  if (timing === null) return true
  return !Number.isFinite(timing.iterations) || typeof timing.duration !== 'number' || !Number.isFinite(timing.duration)
}

const CANVAS_FALLBACK = '#ffffff'

export function canvasBackground(colors: readonly string[]): string {
  return colors.find((color) => ColorMachine.opaque(color)) ?? CANVAS_FALLBACK
}

export function reuseMirror(
  current: {readonly route: string; readonly connected: boolean} | null,
  input: {readonly route: string; readonly fresh: boolean},
): boolean {
  return current !== null && current.connected && !input.fresh && current.route === input.route
}

export function keepQuieting(input: {before: number; after: number; now: number; deadline: number}): boolean {
  return input.after !== input.before && input.now <= input.deadline
}

export function fontsLoading(loaded: boolean, elapsed: number): number | null {
  return loaded ? null : Math.round(elapsed)
}

export function dataUrlBody(url: string): string {
  return url.slice(url.indexOf(',') + 1)
}

export function drawnSize(natural: number, asked: number | undefined): number {
  return natural || Math.max(1, Math.round(asked ?? 1))
}

const ERRORS_KEPT = 20

export function keptErrors(errors: readonly RawThrown[], next: RawThrown): RawThrown[] {
  return [...errors, next].slice(-ERRORS_KEPT)
}
