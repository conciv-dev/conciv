import {PAGE_WIDTHS} from './tolerances.js'
import type {DesignRef} from '../tools/schemas.js'
import type {WidthBand} from '../page/intervals.js'
import type {FomNode, Measured} from '../model/nodes.js'
import type {Tree, Unreached, Unserved} from '../model/tree.js'

export type DesignFrame = {readonly design: DesignRef; readonly tree: Tree<FomNode>}

export type GovernedFrame = {
  readonly frame: DesignFrame
  readonly band: WidthBand
  readonly readings: readonly Measured[]
}

export type Governing = {
  readonly governed: readonly GovernedFrame[]
  readonly widthless: readonly DesignFrame[]
  readonly ungoverned: readonly Unserved[]
}

const MIN_FRAME_WIDTH = 240

const MAX_FRAME_WIDTH = 4000

const NEXT = 1

const ONE_PIXEL = 1

const ONE_FRAME = 1

const ONE_WIDTH = 1

const NO_WIDTHS = 0

const UNBOUNDED = null

export const EVERY_WIDTH: WidthBand = {from: NO_WIDTHS, to: UNBOUNDED}

export const NOTHING_IN_THE_BAND =
  'the page measured nothing in the band this frame governs, so there was no page side to pair it against'

export const PAST_THE_DEADLINE =
  'the page pairing timed out, so pending lists every design node in this frame. Any pairing shown for it was stored earlier'

const FRAME_WIDTH_DESIGN_SOURCE = 'the design frame width'

const WIDTHLESS =
  'the frame states no width a band could be built from, so it governs nothing while another frame of this target does'

export const widthlessFrames = (frames: readonly DesignFrame[]): readonly Unreached[] =>
  frames.map((frame) => ({designSource: `${FRAME_WIDTH_DESIGN_SOURCE} of ${frame.design.node}`, reason: WIDTHLESS}))

const frameWidth = (tree: Tree<FomNode>): number | null => {
  const width = Math.round(tree.root.box.w)
  return width < MIN_FRAME_WIDTH || width > MAX_FRAME_WIDTH ? null : width
}

const ascending = (left: number, right: number): number => left - right

const frameWidths = (frames: readonly DesignFrame[]): readonly number[] =>
  [...new Set(frames.map((frame) => frameWidth(frame.tree)).filter((width) => width !== null))].toSorted(ascending)

export const framesToMeasure = (read: readonly {readonly design: DesignRef; readonly tree: Tree<FomNode> | null}[]) => {
  const frames = read.flatMap(({design, tree}) => (tree === null ? [] : [{design, tree}]))
  const stated = frameWidths(frames)
  return {frames, widths: stated.length === NO_WIDTHS ? PAGE_WIDTHS : stated}
}

const readBand = (width: number, widths: readonly number[]): WidthBand => {
  const after = widths[widths.indexOf(width) + NEXT]
  return {from: width, to: after === undefined ? UNBOUNDED : after - ONE_PIXEL}
}

export const withinBand = (band: WidthBand, width: number): boolean =>
  width >= band.from && (band.to === UNBOUNDED || width <= band.to)

export const bandsOverlap = (left: WidthBand, right: WidthBand): boolean =>
  withinBand(left, right.from) || withinBand(right, left.from)

export const governingWidth = (input: {readonly widths: readonly number[]; readonly width: number}): number | null =>
  input.widths.find((frame) => withinBand(readBand(frame, input.widths), input.width)) ?? null

const statedWidths = (widths: readonly number[]): string => widths.map((width) => `${String(width)}px`).join(', ')

const sayUngoverned = (width: number, widths: readonly number[]): Unserved => ({
  width,
  instead: null,
  reason: `no frame of this target is drawn at or below ${String(width)}px and a frame states nothing narrower than it is drawn, so the frames this target does state (${statedWidths(widths)}) govern nothing at this width`,
})

const nearestFirst = (readings: readonly Measured[], width: number): readonly Measured[] =>
  readings.toSorted(
    (left, right) => Math.abs(Math.round(left.width) - width) - Math.abs(Math.round(right.width) - width),
  )

export const governFrames = (input: {
  readonly frames: readonly DesignFrame[]
  readonly readings: readonly Measured[]
}): Governing => {
  const widths = frameWidths(input.frames)
  if (widths.length === NO_WIDTHS || input.frames.length === ONE_FRAME)
    return {
      governed: input.frames.map((frame) => ({frame, band: EVERY_WIDTH, readings: input.readings})),
      widthless: [],
      ungoverned: [],
    }
  const banded = input.frames.map((frame) => ({frame, width: frameWidth(frame.tree)}))
  const governed = banded.flatMap((one): readonly GovernedFrame[] => {
    if (one.width === null) return []
    const band = widths.length === ONE_WIDTH ? EVERY_WIDTH : readBand(one.width, widths)
    const readings = input.readings.filter((reading) => withinBand(band, Math.round(reading.width)))
    return [{frame: one.frame, band, readings: nearestFirst(readings, one.width)}]
  })
  const taken = new Set(governed.flatMap((one) => one.readings.map((reading) => Math.round(reading.width))))
  const ungoverned = [...new Set(input.readings.map((reading) => Math.round(reading.width)))]
    .filter((width) => !taken.has(width))
    .toSorted(ascending)
    .map((width) => sayUngoverned(width, widths))
  return {governed, widthless: banded.flatMap((one) => (one.width === null ? [one.frame] : [])), ungoverned}
}
