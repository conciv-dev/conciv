export * as PaintSampleMachine from './paint-sample-machine.js'
import {ColorMachine} from '../geometry/color-machine.js'
import {BoxMachine} from '../geometry/box-machine.js'
import type {Axis, Box, DesignNode} from '../model/design.js'
import {RasterMachine, type Bitmap} from '../raster/raster-machine.js'

export type SampleRules = {
  readonly edgeThreshold: number
  readonly geometryPx: number
  readonly glyphHalo: number
  readonly colorDeltaE: number
}

type FillShape =
  | {readonly kind: 'solid'}
  | {readonly kind: 'picture'}
  | {readonly kind: 'gradient'; readonly axis: Axis; readonly from: string; readonly to: string}

const SOLID: FillShape = {kind: 'solid'}
const PICTURE: FillShape = {kind: 'picture'}
const MIN_LINES = 2

export function samplePaint(root: DesignNode, bitmap: Bitmap, rules: SampleRules): DesignNode {
  return {...root, children: root.children.map((child) => painted(child, bitmap, rules))}
}

function painted(node: DesignNode, bitmap: Bitmap, rules: SampleRules): DesignNode {
  const children = node.children.map((child) => painted(child, bitmap, rules))
  const {kind} = node
  if (kind.type !== 'box' || kind.paint !== undefined) return {...node, children}
  const background = hex(RasterMachine.backgroundRgb(bitmap, node.box, rules.edgeThreshold))
  const holes = node.children.map((child) => BoxMachine.expand(child.box, rules.glyphHalo))
  const shape = fillShape(bitmap, BoxMachine.inset(node.box, rules.geometryPx + kind.radius), holes, rules)
  if (shape.kind === 'picture' && holes.length === 0) return {...node, kind: {type: 'image', holds: 0}, children: []}
  if (shape.kind === 'gradient')
    return {
      ...node,
      children,
      kind: {...kind, paint: {background, gradient: {axis: shape.axis, from: shape.from, to: shape.to}}},
    }
  return {...node, children, kind: {...kind, paint: {background}}}
}

function hex(channels: readonly number[]): string {
  return `#${channels.map((value) => Math.round(value).toString(16).padStart(2, '0')).join('')}`
}

function fillShape(bitmap: Bitmap, box: Box, holes: readonly Box[], rules: SampleRules): FillShape {
  const area = BoxMachine.rounded(box)
  if (area.w < MIN_LINES || area.h < MIN_LINES) return SOLID
  const rows = lineMeans(bitmap, area, holes, 'vertical')
  const columns = lineMeans(bitmap, area, holes, 'horizontal')
  const vertical = varies(rows, rules.colorDeltaE)
  const horizontal = varies(columns, rules.colorDeltaE)
  if (!vertical && !horizontal) return SOLID
  if (vertical && horizontal) return PICTURE
  const axis: Axis = vertical ? 'vertical' : 'horizontal'
  const means = vertical ? rows : columns
  const from = means[0]
  const to = means.at(-1)
  if (from === undefined || to === undefined || !smooth(means, rules.colorDeltaE)) return PICTURE
  return {kind: 'gradient', axis, from, to}
}

function inHole(holes: readonly Box[], x: number, y: number): boolean {
  return holes.some((hole) => BoxMachine.containsPoint(hole, {x, y}))
}

function lineMeans(bitmap: Bitmap, area: Box, holes: readonly Box[], axis: Axis): string[] {
  const lines = axis === 'vertical' ? area.h : area.w
  const across = axis === 'vertical' ? area.w : area.h
  return Array.from({length: lines}, (_unused, line) => line).flatMap((line) => {
    const total = Array.from({length: across}, (_unused, step) => step).reduce(
      (sums, step) => {
        const x = area.x + (axis === 'vertical' ? step : line)
        const y = area.y + (axis === 'vertical' ? line : step)
        if (x < 0 || y < 0 || x >= bitmap.width || y >= bitmap.height || inHole(holes, x, y)) return sums
        const index = (y * bitmap.width + x) * 4
        return {
          red: sums.red + (bitmap.data[index] ?? 0),
          green: sums.green + (bitmap.data[index + 1] ?? 0),
          blue: sums.blue + (bitmap.data[index + 2] ?? 0),
          count: sums.count + 1,
        }
      },
      {red: 0, green: 0, blue: 0, count: 0},
    )
    return total.count === 0 ? [] : [hex([total.red, total.green, total.blue].map((sum) => sum / total.count))]
  })
}

function varies(means: readonly string[], deltaE: number): boolean {
  const first = means[0]
  const last = means.at(-1)
  return first !== undefined && last !== undefined && ColorMachine.distance(first, last) > deltaE
}

function smooth(means: readonly string[], deltaE: number): boolean {
  return means.every((mean, index) => {
    const next = means[index + 1]
    return next === undefined || ColorMachine.distance(mean, next) <= deltaE
  })
}
