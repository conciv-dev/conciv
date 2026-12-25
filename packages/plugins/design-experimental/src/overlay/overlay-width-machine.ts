import {governingWidth} from '../pairing/governs.js'
import type {StoredFrame} from '../services/mapping-store.js'
import type {WidthInterval} from '../store/seen.js'
import type {DesignRef} from '../tools/schemas.js'

export type FrameChosen = {
  readonly design: DesignRef | null
  readonly width: number | null
  readonly governs: boolean
}

export type BandChosen = {
  readonly at: number
  readonly band: WidthInterval
  readonly covers: boolean
}

const NONE = 0

const ONE_FRAME = 1

const narrowestFirst = (frames: readonly StoredFrame[]): readonly StoredFrame[] =>
  frames.toSorted((one, other) => one.width - other.width)

export const chooseFrame = (input: {readonly frames: readonly StoredFrame[]; readonly width: number}): FrameChosen => {
  const ordered = narrowestFirst(input.frames)
  const [narrowest] = ordered
  if (narrowest === undefined) return {design: null, width: null, governs: false}
  if (ordered.length === ONE_FRAME) return {design: narrowest.design, width: narrowest.width, governs: true}
  const governing = governingWidth({widths: ordered.map((frame) => frame.width), width: input.width})
  const found = ordered.find((frame) => frame.width === governing)
  if (found === undefined) return {design: narrowest.design, width: narrowest.width, governs: false}
  return {design: found.design, width: found.width, governs: true}
}

const distanceTo = (band: WidthInterval, width: number): number =>
  width < band.from ? band.from - width : Math.max(width - band.to, NONE)

const nearestFirst = (bands: readonly WidthInterval[], width: number): readonly WidthInterval[] =>
  bands.toSorted((one, other) => {
    const apart = distanceTo(one, width) - distanceTo(other, width)
    return apart === NONE ? one.from - other.from : apart
  })

export const chooseBand = (input: {
  readonly bands: readonly WidthInterval[]
  readonly width: number
}): BandChosen | null => {
  const [nearest] = nearestFirst(input.bands, input.width)
  if (nearest === undefined) return null
  const covers = distanceTo(nearest, input.width) === NONE
  return {at: covers ? input.width : nearest.width, band: nearest, covers}
}
