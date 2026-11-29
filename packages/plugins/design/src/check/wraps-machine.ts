export * as WrapsMachine from './wraps-machine.js'
import type {Box} from '../model/design.js'
import type {Live} from '../model/live.js'
import {BoxMachine} from '../geometry/box-machine.js'
import type {Look} from './look-machine.js'

export type Wrap = {
  readonly node: string
  readonly lines: number
  readonly frame: number
  readonly line: {readonly index: number; readonly page: number; readonly drawn: number} | null
}

export type InkBands = {readonly node: string; readonly bands: readonly Box[]}

export type Inked = Readonly<Record<string, readonly Box[] | null>>

type LineEnd = {readonly page: number; readonly drawn: number}

const EDGE_EM = 0.25

type Text = {readonly look: Look; readonly lineHeight: number; readonly frame: number; readonly rows: readonly Box[]}

function texts(looks: readonly Look[], first: (id: string) => Live | undefined): Text[] {
  return looks.flatMap((look) => {
    const element = first(look.node)
    if (look.type !== 'TEXT' || look.lineHeight === null || element === undefined) return []
    const frame = Math.round(look.h / look.lineHeight)
    const rows = readLines(element.glyphs.flatMap((glyph) => glyph.boxes))
    if (frame <= 0 || rows.length <= 0) return []
    return [{look, lineHeight: look.lineHeight, frame, rows}]
  })
}

export function inkBands(looks: readonly Look[], first: (id: string) => Live | undefined): InkBands[] {
  return texts(looks, first).map(({look, lineHeight, frame, rows}) => ({
    node: look.node,
    bands: rows
      .slice(0, frame)
      .map((_row, index) => ({x: look.x, y: look.y + index * lineHeight, w: look.w, h: lineHeight})),
  }))
}

export function readWraps(
  looks: readonly Look[],
  first: (id: string) => Live | undefined,
  inked: Inked | null,
): Wrap[] {
  return texts(looks, first).flatMap(({look, lineHeight, frame, rows}): Wrap[] => {
    const lines = rows.length
    const ends = inked === null ? null : lineEnds(rows.slice(0, frame), lineHeight, inked[look.node] ?? null)
    const tolerance = look.fontSize ?? lineHeight
    if (ends !== null && metricBreak(ends, look.w, tolerance)) return []
    if (lines !== frame) return [{node: look.node, lines, frame, line: null}]
    const line = ends === null ? null : brokenLine(ends, tolerance)
    return line === null ? [] : [{node: look.node, lines, frame, line}]
  })
}

function lineEnds(rows: readonly Box[], lineHeight: number, ink: readonly Box[] | null): LineEnd[] | null {
  if (ink === null || ink.some((box) => box.h >= lineHeight)) return null
  return rows.map((row, index) => ({page: row.w, drawn: ink[index]?.w ?? row.w}))
}

function metricBreak(ends: readonly LineEnd[], width: number, tolerance: number): boolean {
  const first = ends.find((end) => Math.abs(end.page - end.drawn) > tolerance)
  return first !== undefined && Math.max(first.page, first.drawn) > width - tolerance * EDGE_EM
}

function brokenLine(ends: readonly LineEnd[], tolerance: number) {
  const gaps = ends.map((end) => end.page - end.drawn)
  const index = gaps.findIndex((gap, at) => {
    const next = gaps[at + 1] ?? 0
    return Math.abs(gap) > tolerance && Math.abs(next) > tolerance && Math.sign(gap) !== Math.sign(next)
  })
  const end = ends[index]
  return end === undefined ? null : {index, page: Math.round(end.page), drawn: end.drawn}
}

export function readLines(boxes: readonly Box[]): Box[] {
  return boxes
    .toSorted((a, b) => a.y + a.h / 2 - (b.y + b.h / 2))
    .reduce<Box[]>((found, box) => {
      const last = found.at(-1)
      if (last === undefined || box.y + box.h / 2 > BoxMachine.bottom(last)) return [...found, box]
      const x = Math.min(last.x, box.x)
      const right = Math.max(BoxMachine.right(last), BoxMachine.right(box))
      return [...found.slice(0, -1), {...last, x, w: right - x}]
    }, [])
}

export function wrapText(wrap: Wrap): string {
  if (wrap.line !== null)
    return `breaks its lines where the frame does not: line ${wrap.line.index + 1} is ${wrap.line.page}px wide, the frame's is ${wrap.line.drawn}px`
  return `${wrap.lines > wrap.frame ? 'wraps to' : 'breaks into'} ${wrap.lines} ${wrap.lines === 1 ? 'line' : 'lines'}, the frame has ${wrap.frame}`
}
