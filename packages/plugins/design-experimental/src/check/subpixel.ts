import type {Compare, Mask} from './renders.js'
import {CHANNELS, type Pixels} from '../raster/raster.js'

const NOTHING = 0

const STEP = 1

const ONE = 1

const HALF = 0.5

export type Half = {readonly dx: number; readonly dy: number}

export type Resampled = 'page' | 'design'

export type Subpixel =
  | {
      readonly read: 'displaced'
      readonly accounted: number
      readonly by: Half
      readonly resampled: Resampled
      readonly reason: string
    }
  | {readonly read: 'still'; readonly reason: string}
  | {readonly read: 'unread'; readonly reason: string}

const PAGE: Resampled = 'page'

const DESIGN: Resampled = 'design'

const SIDES: readonly Resampled[] = [PAGE, DESIGN]

const HALVES: readonly Half[] = [
  {dx: NOTHING, dy: HALF},
  {dx: NOTHING, dy: -HALF},
  {dx: HALF, dy: NOTHING},
  {dx: -HALF, dy: NOTHING},
  {dx: HALF, dy: HALF},
  {dx: HALF, dy: -HALF},
  {dx: -HALF, dy: HALF},
  {dx: -HALF, dy: -HALF},
]

export const NOTHING_DIFFERED =
  'the comparison found nothing differing in what it weighed here, so no difference of this region stood to be accounted for by a displacement of less than one pixel'

const THE_TWO_GRIDS =
  'which is a displacement no offset of whole pixels reaches: two renderers that put one edge in the same place spread its ink over different device rows, so the ink agrees and how it falls on the grid does not'

const NOTHING_IS_REMOVED =
  'Nothing is left out of the comparison for this and no count of this answer is reduced by it: these pixels are a part of compared.differing, named here rather than taken out of it, and they are read off the weighed difference alone, so the glyph pixels compared.text accounts for are not among them'

const WHAT_THIS_CANNOT_DECIDE =
  'A page that truly draws a rule half a pixel from where the design states it renders the same difference as a renderer that spreads one: nothing in two pictures tells those apart, and this channel does not. Which it is is decided where the geometry is read and not here — a length the page declares is held to half a pixel and a departure names it, while a length only a rendered box states is held to two, where an authored error of half a pixel escapes that reading as well as this one'

const WHAT_THIS_RANKS =
  'The count ranks nothing and is no figure to compare two builds of one region by: it is the part of one build\u2019s difference that one resample of one picture accounts for, it moves with how each renderer rasterises what that build draws rather than with how close the build is, and one resample carries one displacement, so a region whose rules are displaced on both axes is understated by it'

const said = (by: Half): string => `${String(by.dx)} across and ${String(by.dy)} down`

const sayWhatHalfAPixelAccountsFor = (input: {
  readonly accounted: number
  readonly differing: number
  readonly by: Half
  readonly resampled: Resampled
}): string =>
  `${String(input.accounted)} of the ${String(input.differing)} differing pixels the comparison weighed stop differing once the picture of the ${input.resampled} is resampled ${said(input.by)}, ${THE_TWO_GRIDS}. ${NOTHING_IS_REMOVED}. ${WHAT_THIS_CANNOT_DECIDE}. ${WHAT_THIS_RANKS}.`

const sayNoHalfPixelAccountsForAny = (differing: number): string =>
  `the comparison weighed ${String(differing)} differing pixels and resampling either picture by half a pixel, on either axis or both, stops none of them differing, so no part of this difference is a displacement of less than one pixel: what differs here differs in more than where its edges fall on the device grid`

const within = (value: number, ceiling: number): number => Math.min(Math.max(value, NOTHING), ceiling - STEP)

const sampled = (input: {
  readonly picture: Pixels
  readonly x: number
  readonly y: number
  readonly channel: number
}): number => {
  const {channel, picture, x, y} = input
  const left = Math.floor(x)
  const top = Math.floor(y)
  const across = x - left
  const down = y - top
  const at = (column: number, row: number): number =>
    picture.data[(within(row, picture.height) * picture.width + within(column, picture.width)) * CHANNELS + channel] ??
    NOTHING
  const above = at(left, top) * (ONE - across) + at(left + STEP, top) * across
  const below = at(left, top + STEP) * (ONE - across) + at(left + STEP, top + STEP) * across
  return above * (ONE - down) + below * down
}

const displacedWhereItDiffers = (input: {
  readonly picture: Pixels
  readonly weighed: Mask
  readonly by: Half
}): Pixels => {
  const {by, picture, weighed} = input
  const data = new Uint8Array(picture.data)
  for (let at = NOTHING; at < weighed.differs.length; at += STEP) {
    if (weighed.differs[at] === NOTHING) continue
    const x = at % weighed.width
    const y = Math.floor(at / weighed.width)
    const into = (y * picture.width + x) * CHANNELS
    for (let channel = NOTHING; channel < CHANNELS; channel += STEP)
      data[into + channel] = Math.round(sampled({picture, x: x + by.dx, y: y + by.dy, channel}))
  }
  return {width: picture.width, height: picture.height, data}
}

const countDiffering = (weighed: Mask): number => {
  let differing = NOTHING
  for (let at = NOTHING; at < weighed.differs.length; at += STEP) if (weighed.differs[at] !== NOTHING) differing += STEP
  return differing
}

const stoppedDiffering = (input: {readonly weighed: Mask; readonly after: Mask}): number => {
  const {after, weighed} = input
  let accounted = NOTHING
  for (let at = NOTHING; at < weighed.differs.length; at += STEP)
    if (weighed.differs[at] !== NOTHING && after.differs[at] === NOTHING) accounted += STEP
  return accounted
}

type Closed = {readonly accounted: number; readonly by: Half; readonly resampled: Resampled}

const NOTHING_CLOSED: Closed = {accounted: NOTHING, by: {dx: NOTHING, dy: NOTHING}, resampled: PAGE}

const closedBy = (input: {
  readonly page: Pixels
  readonly design: Pixels
  readonly weighed: Mask
  readonly compare: Compare
  readonly by: Half
  readonly resampled: Resampled
}): Closed => {
  const {by, compare, design, page, resampled, weighed} = input
  const displaced = displacedWhereItDiffers({picture: resampled === PAGE ? page : design, weighed, by})
  const after = resampled === PAGE ? compare(displaced, design) : compare(page, displaced)
  return {accounted: stoppedDiffering({weighed, after}), by, resampled}
}

export const readSubpixel = (input: {
  readonly page: Pixels
  readonly design: Pixels
  readonly weighed: Mask
  readonly compare: Compare
}): Subpixel => {
  const differing = countDiffering(input.weighed)
  if (differing === NOTHING) return {read: 'unread', reason: NOTHING_DIFFERED}
  const best = SIDES.flatMap((resampled) => HALVES.map((by) => closedBy({...input, by, resampled}))).reduce(
    (held, one) => (one.accounted > held.accounted ? one : held),
    NOTHING_CLOSED,
  )
  if (best.accounted === NOTHING) return {read: 'still', reason: sayNoHalfPixelAccountsForAny(differing)}
  return {
    read: 'displaced',
    accounted: best.accounted,
    by: best.by,
    resampled: best.resampled,
    reason: sayWhatHalfAPixelAccountsFor({
      accounted: best.accounted,
      differing,
      by: best.by,
      resampled: best.resampled,
    }),
  }
}
