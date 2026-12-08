import {clamp} from 'es-toolkit'
import type {TriggerEdge} from '../launcher/geometry.js'
import type {Box} from '../launcher/layout.js'

export type Bend = {edge: TriggerEdge; depth: number; peak: number}
type Axis = 'x' | 'y'
type Band = {along: Axis; across: Axis; toward: 1 | -1; start: 'left' | 'top'; length: 'width' | 'height'}
type BandMap = {href: string; across: Axis; region: {x: number; y: number; width: number; height: number}}

const BANDS: Record<TriggerEdge, Band> = {
  top: {along: 'x', across: 'y', toward: 1, start: 'left', length: 'width'},
  bottom: {along: 'x', across: 'y', toward: -1, start: 'left', length: 'width'},
  left: {along: 'y', across: 'x', toward: 1, start: 'top', length: 'height'},
  right: {along: 'y', across: 'x', toward: -1, start: 'top', length: 'height'},
}
const HALF_STOPS = 16

function toScreen(band: Band, local: {along: number; across: number}): {x: number; y: number} {
  const point = {x: 0, y: 0}
  point[band.along] = local.along
  point[band.across] = band.toward * local.across
  return point
}

export function bentBox(options: {box: Box; bend: Bend | null}): Box {
  const {box, bend} = options
  if (!bend) return box
  const shift = toScreen(BANDS[bend.edge], {along: 0, across: bend.depth})
  return {...box, left: box.left + shift.x, top: box.top + shift.y}
}

export function shadowReach(boxShadow: string): number {
  const shadows = boxShadow.split(/,(?![^(]*\))/).filter((shadow) => !shadow.includes('inset'))
  const reaches = shadows.map((shadow) => {
    const [x = 0, y = 0, blur = 0, spread = 0] = [...shadow.matchAll(/(-?\d*\.?\d+)px/g)].map((match) =>
      Number(match[1]),
    )
    return Math.max(Math.abs(x), Math.abs(y)) + blur + Math.max(0, spread)
  })
  return Math.max(0, ...reaches)
}

export function bandMap(options: {bend: Bend; box: Box; drawer: Box; reach: number}): BandMap {
  const {bend, box, drawer, reach} = options
  const band = BANDS[bend.edge]
  const length = drawer[band.length]
  const offset = drawer[band.start] - box[band.start]
  const peak = clamp(bend.peak - drawer[band.start], 0, length)
  const stops = Array.from({length: 2 * HALF_STOPS + 1}, (_, index) => {
    const at = index <= HALF_STOPS ? peak * (index / HALF_STOPS) : peak + (length - peak) * (index / HALF_STOPS - 1)
    const reach = at <= peak ? peak : length - peak
    const share = reach > 0 ? (at - peak) / reach : 0
    const shade = Math.round(127.5 - 127.5 * band.toward * Math.max(0, 1 - share * share))
    return `<stop offset="${length > 0 ? at / length : 0}" stop-color="rgb(${shade},0,128)"/>`
  })
  const from = toScreen(band, {along: offset, across: 0})
  const to = toScreen(band, {along: offset + length, across: 0})
  const region = {x: -reach, y: -reach, width: box.width + 2 * reach, height: box.height + 2 * reach}
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${region.x} ${region.y} ${region.width} ${region.height}" preserveAspectRatio="none"><linearGradient id="r" gradientUnits="userSpaceOnUse" x1="${from.x}" y1="${from.y}" x2="${to.x}" y2="${to.y}">${stops.join('')}</linearGradient><rect x="${region.x}" y="${region.y}" width="${region.width}" height="${region.height}" fill="url(#r)"/></svg>`
  return {href: `data:image/svg+xml,${encodeURIComponent(svg)}`, across: band.across, region}
}
