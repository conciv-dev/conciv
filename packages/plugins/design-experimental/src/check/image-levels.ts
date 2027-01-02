import type {Ref} from '../model/ref.js'
import type {Tree} from '../model/tree.js'
import type {Box, Size} from '../model/geometry.js'
import {overlapFromTheCorner} from '../raster/compare.js'
import {CHANNELS, type Pixels} from '../raster/raster.js'
import {readSubpixel, type Subpixel} from './subpixel.js'
import {anchorsItsPair, type Edge} from '../model/edge.js'
import {MEASURED_TOLERANCES} from '../pairing/tolerances.js'
import type {Bitmap, Compare, Mask, Render} from './renders.js'
import {paintedOutside, type PaintedOutside} from './outside.js'
import {type Components, deltaE2000, type FomPaint, readLab} from '../model/paint.js'
import {
  type Ancestry,
  type DomNode,
  type FomKind,
  type FomNode,
  type Mark,
  readDomParents,
  type Tolerances,
} from '../model/nodes.js'

export type Level = 'asset' | 'shot' | 'screen'

export type Point = {readonly x: number; readonly y: number}

export type By = {readonly dx: number; readonly dy: number}

type Sized = {readonly width: number; readonly height: number}

export type Framed = {readonly target: Ref; readonly design: Ref; readonly box: Box}

export type DesignBox =
  | {readonly states: 'box'; readonly box: Box; readonly outside: PaintedOutside}
  | {readonly states: 'nothing'; readonly reason: string}

export type SideFrame = {
  readonly target: Ref
  readonly design: Ref
  readonly box: Box
  readonly inPage: Box
  readonly inDesign: DesignBox
}

export type PairedFrames = {
  readonly frames: readonly Framed[]
  readonly unmeasured: readonly Ref[]
  readonly carried: readonly Framed[]
}

export type SideFrames = {
  readonly frames: readonly SideFrame[]
  readonly unmeasured: readonly Ref[]
  readonly carried: readonly Framed[]
}

export type Cut =
  | {readonly sides: 'both'; readonly inPage: Box; readonly inDesign: Box; readonly outside: PaintedOutside}
  | {readonly sides: 'page'; readonly inPage: Box; readonly reason: string}

export type Registered =
  | {
      readonly put: 'measured'
      readonly dx: number
      readonly dy: number
      readonly atZero: number
      readonly atOffset: number
    }
  | {
      readonly put: 'unlike'
      readonly dx: number
      readonly dy: number
      readonly atZero: number
      readonly atOffset: number
      readonly agreeing: number
      readonly apart: number
      readonly reason: string
    }
  | {readonly put: 'unread'; readonly reason: string}

export type TextRegions =
  | {readonly read: 'boxes'; readonly inPicture: readonly Box[]; readonly reason: string}
  | {readonly read: 'unread'; readonly reason: string}

export type ArtworkFit = Extract<FomPaint, {readonly layer: 'image'}>['fit']

export type ArtworkDrawn = {
  readonly kind: Mark['kind']
  readonly source: string
  readonly natural: Size
}

export type ArtworkStated = {
  readonly kind: FomKind
  readonly source: string | null
  readonly fit: ArtworkFit | null
}

export type ArtworkCandidate = {
  readonly target: Ref
  readonly design: Ref
  readonly inPage: Box
  readonly inDesign: Box
  readonly interior: Box
  readonly drawn: ArtworkDrawn
  readonly stated: ArtworkStated
  readonly boxes: 'one' | 'apart'
}

export type ArtworkAgreement =
  | {
      readonly read: 'contours'
      readonly onTheContours: number
      readonly differing: number
      readonly weighed: number
      readonly apartFromTheContours: number
      readonly leftOutAsText: number
    }
  | {readonly read: 'unread'; readonly reason: string}

export type ArtworkSeen = {readonly candidate: ArtworkCandidate; readonly agrees: ArtworkAgreement}

export type ArtworkRegions =
  | {readonly read: 'candidates'; readonly candidates: readonly ArtworkCandidate[]; readonly reason: string}
  | {readonly read: 'unread'; readonly reason: string}

export type Taken =
  | {readonly took: 'rendered'; readonly page: Render; readonly design: Render}
  | {readonly took: 'unread'; readonly reason: string}

export type Look = {
  readonly level: Level
  readonly at: Ref | null
  readonly origin: Point
  readonly frames: readonly SideFrame[]
  readonly text: TextRegions
  readonly artwork: ArtworkRegions
  readonly taken: Taken
}

export type LevelDifference = {
  readonly level: Level
  readonly target: Ref | null
  readonly design: Ref | null
  readonly box: Box
  readonly expectedByChance: number
}

export type UnreadLevel = {readonly level: Level; readonly at: Ref | null; readonly reason: string}

export type PairReading = {
  readonly level: Level
  readonly target: Ref
  readonly design: Ref
  readonly box: Box
  readonly cut: Cut
  readonly pixels: number
  readonly differing: number
  readonly excluded: number | null
}

export type LevelTextLeftOut =
  | {
      readonly level: Level
      readonly at: Ref | null
      readonly left: 'out'
      readonly pixels: number
      readonly differing: number
      readonly reason: string
    }
  | {readonly level: Level; readonly at: Ref | null; readonly left: 'unread'; readonly reason: string}

export type LevelArtworkLeftOut =
  | {
      readonly level: Level
      readonly at: Ref | null
      readonly left: 'out'
      readonly pixels: number
      readonly differing: number
      readonly reason: string
      readonly seen: readonly ArtworkSeen[]
    }
  | {readonly level: Level; readonly at: Ref | null; readonly left: 'unread'; readonly reason: string}

export type Weighed = {
  readonly level: Level
  readonly mask: Mask
  readonly text: readonly Box[]
  readonly differing: number
  readonly unattributed: number
}

export type LevelSubpixel = {readonly level: Level; readonly at: Ref | null; readonly read: Subpixel}

export type Looking = {
  readonly differences: readonly LevelDifference[]
  readonly readings: readonly PairReading[]
  readonly text: readonly LevelTextLeftOut[]
  readonly artwork: readonly LevelArtworkLeftOut[]
  readonly subpixel: readonly LevelSubpixel[]
  readonly weighed: readonly Weighed[]
  readonly unread: readonly UnreadLevel[]
}

export type AssetCandidate = {readonly frame: Framed; readonly stated: string; readonly loaded: string}

type Claim = {
  readonly target: Ref | null
  readonly design: Ref | null
  readonly box: Box
  readonly pixels: number
  readonly differing: number
}

const NOTHING = 0

const STEP = 1

const CERTAIN = 1

const UNCLAIMED = -1

const PAINTED_MARKS: readonly string[] = ['image', 'svg']

const NOTHING_LOOKED: Looking = {
  differences: [],
  readings: [],
  text: [],
  artwork: [],
  subpixel: [],
  weighed: [],
  unread: [],
}

const EXCLUDED = 1

const AT_ONE_SCALE = 0.01

const FEW = 3

const FRAMES_DESIGN_UNREAD =
  'the design side of this region was not read here, so nothing states where in the design picture this node sits and a crop cut at the page\u2019s own box would picture whatever the design happens to hold there'

const FRAMES_REGION_UNSTATED =
  'the design states no node at the key this region names, so nothing states where in the design picture this node sits and a crop cut at the page\u2019s own box would picture whatever the design happens to hold there'

const NODE_UNSTATED =
  'the design states no node at the key this pair names on its side, so nothing states where in the design picture it sits and a crop cut at the page\u2019s own box would picture whatever the design happens to hold there'

const TEXT_KIND: FomKind = 'text'

const WHY_TEXT_IS_LEFT_OUT =
  'because Figma hints glyphs its own way and the browser the operating system\u2019s, so type stated identically still differs at every glyph edge, and what each side states about its type is compared in the type channel instead'

const GLYPHS_THE_PAGE_STATED = `the boxes the page stated for the glyphs of each node\u2019s own text were left out of the comparison, and nothing more of the nodes that hold them, so what is painted behind that text was still weighed; on the design side the box of each text node was left out whole, which is all Figma states. Both were left out ${WHY_TEXT_IS_LEFT_OUT}`

const NO_TEXT_ON_THE_PAGE = `no node of the page region draws text of its own, so nothing of the page side was left out of the comparison and neither reading of what the page states about its glyphs was used; whatever text nodes the design states were left out whole, which is all Figma states, ${WHY_TEXT_IS_LEFT_OUT}`

const BOXES_OF_THE_ELEMENTS = `the page stated no glyph boxes for at least one node that draws its own text, so the whole box of each such node was left out of the comparison, which leaves out whatever is painted behind that text along with it; where the page did state glyph boxes only those were left out, and on the design side the box of each text node was left out whole. All were left out ${WHY_TEXT_IS_LEFT_OUT}`

const DESIGN_UNREAD =
  'the design side of this region was not read here, so no node of it is known to draw text and nothing was left out of the comparison on either side'

const REGION_UNSTATED =
  'the design states no node at the key this region names, so no node of it is known to draw text and nothing was left out of the comparison on either side'

const NEIGHBOURS: readonly (readonly [number, number])[] = [
  [-STEP, NOTHING],
  [STEP, NOTHING],
  [NOTHING, -STEP],
  [NOTHING, STEP],
]

const APART = 24

const WITHIN = 16

const AGREEING_AT_LEAST = 0.75

const APART_AT_MOST = 0.1

const AS_A_PERCENT = 100

const RED_LUMINANCE = 0.299

const GREEN_LUMINANCE = 0.587

const BLUE_LUMINANCE = 0.114

const AT_GREEN = 1

const AT_BLUE = 2

const LEVELS_PER_CHANNEL = 255

const AT_GREEN_PLACE = 256

const AT_RED_PLACE = 65_536

const COLOURS = 16_777_216

const APART_IN_COLOUR = MEASURED_TOLERANCES.color.provisionalTextAndEdgeDeltaE2000

export const A_CROP_IS_UNMARKED =
  'one of the two crops of this pair carries no edge of its own, so nothing in them states whether they were cut of the same thing, and an offset of zero here would claim they agree where nothing was read'

export const NO_CROP_TO_MEASURE =
  'no crop was kept on both sides of this pair, so there was nothing to measure one against the other; why none was kept is said in the pictures of this pair'

type Profile = {
  readonly marks: Uint8Array
  readonly rows: Int32Array
  readonly columns: Int32Array
  readonly marked: number
}

const luminanceAt = (pixels: Pixels, at: number): number =>
  RED_LUMINANCE * (pixels.data[at * CHANNELS] ?? NOTHING) +
  GREEN_LUMINANCE * (pixels.data[at * CHANNELS + AT_GREEN] ?? NOTHING) +
  BLUE_LUMINANCE * (pixels.data[at * CHANNELS + AT_BLUE] ?? NOTHING)

const readProfile = (pixels: Pixels): Profile => {
  const marks = new Uint8Array(pixels.width * pixels.height)
  const rows = new Int32Array(pixels.height)
  const columns = new Int32Array(pixels.width)
  let marked = NOTHING
  for (let y = STEP; y < pixels.height; y += STEP)
    for (let x = STEP; x < pixels.width; x += STEP) {
      const here = luminanceAt(pixels, y * pixels.width + x)
      const left = luminanceAt(pixels, y * pixels.width + x - STEP)
      const above = luminanceAt(pixels, (y - STEP) * pixels.width + x)
      if (Math.abs(here - left) <= APART && Math.abs(here - above) <= APART) continue
      marks[y * pixels.width + x] = STEP
      rows[y] = (rows[y] ?? NOTHING) + STEP
      columns[x] = (columns[x] ?? NOTHING) + STEP
      marked += STEP
    }
  return {marks, rows, columns, marked}
}

const agreementAt = (profiles: {readonly page: Int32Array; readonly design: Int32Array}, at: number): number => {
  let total = NOTHING
  for (let index = NOTHING; index < profiles.design.length; index += STEP) {
    const from = index + at
    if (from < NOTHING || from >= profiles.page.length) continue
    total += Math.min(profiles.page[from] ?? NOTHING, profiles.design[index] ?? NOTHING)
  }
  return total
}

const bestOffset = (profiles: {
  readonly page: Int32Array
  readonly design: Int32Array
}): {readonly at: number; readonly agreement: number} => {
  let best = {at: NOTHING, agreement: agreementAt(profiles, NOTHING)}
  for (let away = STEP; away <= WITHIN; away += STEP)
    for (const at of [-away, away]) {
      const agreement = agreementAt(profiles, at)
      if (agreement > best.agreement) best = {at, agreement}
    }
  return best
}

type Alike = {readonly agreeing: number; readonly apart: number}

const NOTHING_SHARED: Alike = {agreeing: NOTHING, apart: CERTAIN}

const NEARBY: readonly (readonly [number, number])[] = [
  [-STEP, -STEP],
  [NOTHING, -STEP],
  [STEP, -STEP],
  [-STEP, NOTHING],
  [NOTHING, NOTHING],
  [STEP, NOTHING],
  [-STEP, STEP],
  [NOTHING, STEP],
  [STEP, STEP],
]

const markedNear = (input: {
  readonly marks: Uint8Array
  readonly within: Sized
  readonly x: number
  readonly y: number
}): boolean =>
  NEARBY.some(([dx, dy]) => {
    const x = input.x + dx
    const y = input.y + dy
    if (x < NOTHING || y < NOTHING || x >= input.within.width || y >= input.within.height) return false
    return input.marks[y * input.within.width + x] === STEP
  })

type SharedPixel = {readonly inPage: number; readonly inDesign: number; readonly onX: number; readonly onY: number}

const eachPixelTheyShare = (input: {
  readonly page: Sized
  readonly design: Sized
  readonly by: By
  readonly count: (at: SharedPixel) => void
}): number => {
  const {by, design, page} = input
  let shared = NOTHING
  for (let y = NOTHING; y < design.height; y += STEP) {
    const onY = y + by.dy
    if (onY < NOTHING || onY >= page.height) continue
    for (let x = NOTHING; x < design.width; x += STEP) {
      const onX = x + by.dx
      if (onX < NOTHING || onX >= page.width) continue
      shared += STEP
      input.count({inPage: onY * page.width + onX, inDesign: y * design.width + x, onX, onY})
    }
  }
  return shared
}

type Counted = {coinciding: number; onThePage: number; inTheDesign: number; differing: number}

const packedAt = (pixels: Pixels, at: number): number =>
  (pixels.data[at * CHANNELS] ?? NOTHING) * AT_RED_PLACE +
  (pixels.data[at * CHANNELS + AT_GREEN] ?? NOTHING) * AT_GREEN_PLACE +
  (pixels.data[at * CHANNELS + AT_BLUE] ?? NOTHING)

const unpacked = (packed: number): Components => ({
  r: Math.floor(packed / AT_RED_PLACE) / LEVELS_PER_CHANNEL,
  g: (Math.floor(packed / AT_GREEN_PLACE) % AT_GREEN_PLACE) / LEVELS_PER_CHANNEL,
  b: (packed % AT_GREEN_PLACE) / LEVELS_PER_CHANNEL,
})

const apartInColour = (input: {readonly page: number; readonly design: number}): boolean => {
  const page = readLab(unpacked(input.page))
  const design = readLab(unpacked(input.design))
  return page === null || design === null || deltaE2000(design, page) > APART_IN_COLOUR
}

const differsInColour = (input: {
  readonly page: number
  readonly design: number
  readonly read: Map<number, boolean>
}): boolean => {
  if (input.page === input.design) return false
  const named = input.design * COLOURS + input.page
  const standing = input.read.get(named)
  if (standing !== undefined) return standing
  const apart = apartInColour({page: input.page, design: input.design})
  input.read.set(named, apart)
  return apart
}

const countOneSharedPixel = (input: {
  readonly crops: {readonly page: Pixels; readonly design: Pixels}
  readonly profiles: {readonly page: Profile; readonly design: Profile}
  readonly tally: Counted
  readonly read: Map<number, boolean>
  readonly at: SharedPixel
}): void => {
  const {at, crops, profiles, read, tally} = input
  if (differsInColour({page: packedAt(crops.page, at.inPage), design: packedAt(crops.design, at.inDesign), read}))
    tally.differing += STEP
  if (profiles.page.marks[at.inPage] === STEP) tally.onThePage += STEP
  if (profiles.design.marks[at.inDesign] !== STEP) return
  tally.inTheDesign += STEP
  if (markedNear({marks: profiles.page.marks, within: crops.page, x: at.onX, y: at.onY})) tally.coinciding += STEP
}

const alikeOnceShifted = (input: {
  readonly crops: {readonly page: Pixels; readonly design: Pixels}
  readonly profiles: {readonly page: Profile; readonly design: Profile}
  readonly by: By
}): Alike => {
  const {by, crops, profiles} = input
  const tally: Counted = {coinciding: NOTHING, onThePage: NOTHING, inTheDesign: NOTHING, differing: NOTHING}
  const read = new Map<number, boolean>()
  const shared = eachPixelTheyShare({
    page: crops.page,
    design: crops.design,
    by,
    count: (at) => countOneSharedPixel({crops, profiles, read, tally, at}),
  })
  const busier = Math.max(tally.onThePage, tally.inTheDesign)
  if (shared === NOTHING || busier === NOTHING) return NOTHING_SHARED
  return {agreeing: tally.coinciding / busier, apart: tally.differing / shared}
}

const asPercent = (share: number): string => `${String(Math.round(share * AS_A_PERCENT))}%`

const sayItIsNotTheSameDrawing = (input: {readonly by: By; readonly alike: Alike}): string =>
  `the two crops of this node agree better ${String(Math.abs(input.by.dx))} across and ${String(
    Math.abs(input.by.dy),
  )} down than where each sits, but shifted that far only ${asPercent(
    input.alike.agreeing,
  )} of the marked edges of the busier crop land on a marked edge of the other and ${asPercent(
    input.alike.apart,
  )} of the pixels the two then share still differ in colour, so the better offset is not one drawing pictured in two places and nothing here says this node merely moved: what it draws is not what the design states, and the finding stays at this node rather than being carried to whatever would have shifted it`

export const beyondTheDisplacementFloor = (by: By): boolean =>
  Math.abs(by.dx) > MEASURED_TOLERANCES.lengthPx || Math.abs(by.dy) > MEASURED_TOLERANCES.lengthPx

const agreesOnceShifted = (alike: Alike): boolean => alike.agreeing >= AGREEING_AT_LEAST && alike.apart <= APART_AT_MOST

export const readRegistration = (crops: {readonly page: Pixels; readonly design: Pixels}): Registered => {
  const page = readProfile(crops.page)
  const design = readProfile(crops.design)
  if (page.marked === NOTHING || design.marked === NOTHING) return {put: 'unread', reason: A_CROP_IS_UNMARKED}
  const down = bestOffset({page: page.rows, design: design.rows})
  const across = bestOffset({page: page.columns, design: design.columns})
  const by = {dx: across.at, dy: down.at}
  const atZero =
    agreementAt({page: page.rows, design: design.rows}, NOTHING) +
    agreementAt({page: page.columns, design: design.columns}, NOTHING)
  const atOffset = down.agreement + across.agreement
  const measured = {dx: by.dx, dy: by.dy, atZero, atOffset}
  if (atOffset <= atZero || !beyondTheDisplacementFloor(by)) return {put: 'measured', ...measured}
  const alike = alikeOnceShifted({crops, profiles: {page, design}, by})
  if (agreesOnceShifted(alike)) return {put: 'measured', ...measured}
  return {
    put: 'unlike',
    ...measured,
    agreeing: alike.agreeing,
    apart: alike.apart,
    reason: sayItIsNotTheSameDrawing({by, alike}),
  }
}

export const atOneScale = (page: number, design: number): boolean =>
  Math.abs(page - design) <= Math.max(page, design) * AT_ONE_SCALE

const forExample = (refs: readonly Ref[]): string =>
  refs
    .slice(NOTHING, FEW)
    .map((one) => one.key)
    .join(', ')

const sayPairsThePageMeasuredNoBoxFor = (unmeasured: readonly Ref[]): string =>
  `the page measured no box for ${String(unmeasured.length)} of the nodes the pairing named, so neither side of those pairs could be cut at a box of its own and no reading of them is reported, for example ${forExample(unmeasured)}`

const sayPairsACoverCarried = (carried: readonly Framed[]): string =>
  `${String(carried.length)} of the pairs this region was read through are page elements a cover carried a design node down to, for example ${forExample(carried.map((frame) => frame.target))}, and the design states one box for the whole of each cover, which is the box of the element the cover is anchored at: weighing a carried element own box against that one box compares two regions rather than one, so each such element is weighed under the pair its cover anchors and no reading of it is reported on its own`

const sayPairsTheDesignStatesNoBoxFor = (input: {readonly unstated: readonly Ref[]; readonly reason: string}): string =>
  `${String(input.unstated.length)} of the pairs this region was read through kept no crop, for example ${forExample(
    input.unstated,
  )}, because ${input.reason}`

export const sayWhatNoCropWasCutFor = (frames: SideFrames): readonly string[] => {
  const unstated = frames.frames.filter((frame) => frame.inDesign.states === 'nothing')
  const reasons = [
    ...new Set(unstated.map((frame) => (frame.inDesign.states === 'nothing' ? frame.inDesign.reason : ''))),
  ]
  return [
    ...(frames.unmeasured.length === NOTHING ? [] : [sayPairsThePageMeasuredNoBoxFor(frames.unmeasured)]),
    ...(frames.carried.length === NOTHING ? [] : [sayPairsACoverCarried(frames.carried)]),
    ...reasons.map((reason) =>
      sayPairsTheDesignStatesNoBoxFor({
        unstated: unstated
          .filter((frame) => frame.inDesign.states === 'nothing' && frame.inDesign.reason === reason)
          .map((frame) => frame.design),
        reason,
      }),
    ),
  ]
}

const entropyAgainstChance = (observed: number, chance: number): number => {
  const agreeing = CERTAIN - observed
  const expectedAgreeing = CERTAIN - chance
  const differingTerm = observed === NOTHING ? NOTHING : observed * Math.log(observed / chance)
  const agreeingTerm = agreeing === NOTHING ? NOTHING : agreeing * Math.log(agreeing / expectedAgreeing)
  return differingTerm + agreeingTerm
}

const readExpectedByChance = (input: {
  readonly tests: number
  readonly pixels: number
  readonly differing: number
  readonly rate: number
}): number => {
  if (input.pixels === NOTHING || input.rate >= CERTAIN) return CERTAIN
  const observed = input.differing / input.pixels
  if (observed <= input.rate) return CERTAIN
  const falseAlarms = input.tests * Math.exp(-input.pixels * entropyAgainstChance(observed, input.rate))
  return Math.min(CERTAIN, falseAlarms)
}

const readArea = (box: Box): number => box.w * box.h

const outward = (box: Box): Box => {
  const left = Math.floor(box.x)
  const top = Math.floor(box.y)
  return {x: left, y: top, w: Math.ceil(box.x + box.w) - left, h: Math.ceil(box.y + box.h) - top}
}

const clipTo = (box: Box, within: Sized): Box => {
  const cut = outward(box)
  const left = Math.max(NOTHING, cut.x)
  const top = Math.max(NOTHING, cut.y)
  const right = Math.min(within.width, cut.x + cut.w)
  const bottom = Math.min(within.height, cut.y + cut.h)
  return {x: left, y: top, w: Math.max(NOTHING, right - left), h: Math.max(NOTHING, bottom - top)}
}

const cutAtItsOwnBox = (input: {readonly inPage: Box; readonly frame: SideFrame}): Cut => {
  const {frame, inPage} = input
  if (frame.inDesign.states === 'nothing') return {sides: 'page', inPage, reason: frame.inDesign.reason}
  const page = outward(frame.inPage)
  const design = outward(frame.inDesign.box)
  return {
    sides: 'both',
    inPage,
    outside: frame.inDesign.outside,
    inDesign: {
      x: inPage.x + design.x - page.x,
      y: inPage.y + design.y - page.y,
      w: Math.max(NOTHING, design.w - (page.w - inPage.w)),
      h: Math.max(NOTHING, design.h - (page.h - inPage.h)),
    },
  }
}

const assignOwners = (mask: Mask, boxes: readonly Box[]): Int32Array => {
  const owners = new Int32Array(mask.width * mask.height).fill(UNCLAIMED)
  const smallestFirst = boxes
    .map((box, at) => ({box, at}))
    .filter(({box}) => readArea(box) > NOTHING)
    .toSorted((one, other) => readArea(one.box) - readArea(other.box))
  for (const {box, at} of smallestFirst) {
    for (let y = box.y; y < box.y + box.h; y += STEP) {
      for (let x = box.x; x < box.x + box.w; x += STEP) {
        const index = y * mask.width + x
        if (owners[index] === UNCLAIMED) owners[index] = at
      }
    }
  }
  return owners
}

const growBlob = (input: {
  readonly mask: Mask
  readonly owners: Int32Array
  readonly taken: Uint8Array
  readonly from: number
}): Claim => {
  const {mask, owners, taken, from} = input
  const stack = [from]
  taken[from] = STEP
  let differing = NOTHING
  let left = mask.width
  let top = mask.height
  let right = NOTHING
  let bottom = NOTHING
  while (stack.length > NOTHING) {
    const index = stack.pop() ?? NOTHING
    const x = index % mask.width
    const y = Math.floor(index / mask.width)
    differing += STEP
    left = Math.min(left, x)
    top = Math.min(top, y)
    right = Math.max(right, x + STEP)
    bottom = Math.max(bottom, y + STEP)
    for (const [dx, dy] of NEIGHBOURS) {
      const nextX = x + dx
      const nextY = y + dy
      if (nextX < NOTHING || nextY < NOTHING || nextX >= mask.width || nextY >= mask.height) continue
      const next = nextY * mask.width + nextX
      if (taken[next] === STEP || mask.differs[next] === NOTHING || owners[next] !== UNCLAIMED) continue
      taken[next] = STEP
      stack.push(next)
    }
  }
  const box = {x: left, y: top, w: right - left, h: bottom - top}
  return {target: null, design: null, box, pixels: readArea(box), differing}
}

const readUnattributed = (mask: Mask, owners: Int32Array): readonly Claim[] => {
  const taken = new Uint8Array(mask.width * mask.height)
  const blobs: Claim[] = []
  for (let index = NOTHING; index < owners.length; index += STEP) {
    if (mask.differs[index] === NOTHING || owners[index] !== UNCLAIMED || taken[index] === STEP) continue
    blobs.push(growBlob({mask, owners, taken, from: index}))
  }
  return blobs
}

type Tally = {pixels: number; differing: number; excluded: number}

const tallyFrames = (input: {
  readonly mask: Mask
  readonly owners: Int32Array
  readonly excluded: Uint8Array
  readonly frames: number
}): readonly Tally[] => {
  const {mask, owners} = input
  const held = Array.from({length: input.frames}, (): Tally => ({
    pixels: NOTHING,
    differing: NOTHING,
    excluded: NOTHING,
  }))
  for (let index = NOTHING; index < owners.length; index += STEP) {
    const tally = held[owners[index] ?? UNCLAIMED]
    if (tally === undefined) continue
    if (input.excluded[index] === EXCLUDED) {
      tally.excluded += STEP
      continue
    }
    tally.pixels += STEP
    if (mask.differs[index] !== NOTHING) tally.differing += STEP
  }
  return held
}

type LeftOut = {readonly pixels: number; readonly differing: number}

const markExcluded = (mask: Mask, boxes: readonly Box[]): Uint8Array => {
  const marked = new Uint8Array(mask.width * mask.height)
  for (const box of boxes)
    for (let y = box.y; y < box.y + box.h; y += STEP)
      for (let x = box.x; x < box.x + box.w; x += STEP) marked[y * mask.width + x] = EXCLUDED
  return marked
}

const withoutExcluded = (mask: Mask, excluded: Uint8Array): Mask => {
  const differs = new Uint8Array(mask.differs)
  for (let at = NOTHING; at < differs.length; at += STEP) if (excluded[at] === EXCLUDED) differs[at] = NOTHING
  return {width: mask.width, height: mask.height, differs}
}

const eitherExcluded = (one: Uint8Array, other: Uint8Array): Uint8Array => {
  const held = new Uint8Array(one)
  for (let at = NOTHING; at < held.length; at += STEP) if (other[at] === EXCLUDED) held[at] = EXCLUDED
  return held
}

const countWeighed = (mask: Mask, excluded: Uint8Array): number => {
  let weighed = NOTHING
  for (let at = NOTHING; at < excluded.length; at += STEP) if (excluded[at] !== EXCLUDED) weighed += STEP
  return weighed
}

const countLeftOut = (mask: Mask, excluded: Uint8Array): LeftOut => {
  let pixels = NOTHING
  let differing = NOTHING
  for (let at = NOTHING; at < excluded.length; at += STEP) {
    if (excluded[at] !== EXCLUDED) continue
    pixels += STEP
    if (mask.differs[at] !== NOTHING) differing += STEP
  }
  return {pixels, differing}
}

const sayNothingWasWeighed = (pixels: number): string =>
  `the comparison covered ${String(pixels)} pixels and the boxes of text-bearing nodes, together with the interiors of the artwork it left out, covered every one of them, so nothing was weighed here and no difference in this region is either reported or ruled out`

const sayWhatWasLeftOut = (look: Look, counted: LeftOut): LevelTextLeftOut =>
  look.text.read === 'unread'
    ? {level: look.level, at: look.at, left: 'unread', reason: look.text.reason}
    : {
        level: look.level,
        at: look.at,
        left: 'out',
        pixels: counted.pixels,
        differing: counted.differing,
        reason: look.text.reason,
      }

const claimDifferences = (input: {
  readonly mask: Mask
  readonly frames: readonly SideFrame[]
  readonly boxes: readonly Box[]
  readonly owners: Int32Array
  readonly tallies: readonly Tally[]
}): readonly Claim[] => {
  const attributed = input.frames.flatMap((frame, at): readonly Claim[] => {
    const tally = input.tallies[at]
    const box = input.boxes[at]
    if (tally === undefined || box === undefined || tally.differing === NOTHING) return []
    return [{target: frame.target, design: frame.design, box, pixels: tally.pixels, differing: tally.differing}]
  })
  return [...attributed, ...readUnattributed(input.mask, input.owners)]
}

type WeighedPixels = {readonly differing: number; readonly unattributed: number}

const countWhatWasWeighed = (mask: Mask, owners: Int32Array): WeighedPixels => {
  let differing = NOTHING
  let unattributed = NOTHING
  for (let at = NOTHING; at < mask.differs.length; at += STEP) {
    if (mask.differs[at] === NOTHING) continue
    differing += STEP
    if (owners[at] === UNCLAIMED) unattributed += STEP
  }
  return {differing, unattributed}
}

const scaleBox = (box: Box, origin: Point, scale: number): Box => ({
  x: (box.x - origin.x) * scale,
  y: (box.y - origin.y) * scale,
  w: box.w * scale,
  h: box.h * scale,
})

const unscaleBox = (box: Box, origin: Point, scale: number): Box => ({
  x: box.x / scale + origin.x,
  y: box.y / scale + origin.y,
  w: box.w / scale,
  h: box.h / scale,
})

const unreadAt = (look: Look, reason: string): Looking => ({
  differences: [],
  readings: [],
  text: [],
  artwork: [],
  subpixel: [],
  weighed: [],
  unread: [{level: look.level, at: look.at, reason}],
})

const readScaled = (look: Look): {readonly page: Render; readonly design: Render} | Looking => {
  if (look.taken.took === 'unread') return unreadAt(look, look.taken.reason)
  const {page, design} = look.taken
  if (!atOneScale(page.scale, design.scale))
    return unreadAt(look, `the page is at ${page.scale}x and the design at ${design.scale}x`)
  if (overlapFromTheCorner({page: page.bitmap, design: design.bitmap}) === null)
    return unreadAt(
      look,
      `the page is ${page.bitmap.width} by ${page.bitmap.height} pixels and the design ${design.bitmap.width} by ${design.bitmap.height}, so they share no region`,
    )
  return {page, design}
}

const readLook = (input: {
  readonly look: Look
  readonly compare: Compare
  readonly tolerances: Tolerances
}): Looking => {
  const {look} = input
  const scaled = readScaled(look)
  if ('unread' in scaled) return scaled
  const mask = input.compare(scaled.page.bitmap, scaled.design.bitmap)
  const pixels = mask.width * mask.height
  if (pixels === NOTHING) return unreadAt(look, 'the comparison covered no pixels')
  const {scale} = scaled.page
  const boxes = look.frames.map((frame) => clipTo(frame.inPage, mask))
  const leftOutBoxes = look.text.read === 'boxes' ? look.text.inPicture.map((box) => clipTo(box, mask)) : []
  const excludedText = markExcluded(mask, leftOutBoxes)
  const artwork = readArtworkBand({
    artwork: look.artwork,
    design: scaled.design.bitmap,
    mask,
    text: excludedText,
  })
  const excluded = eitherExcluded(excludedText, artwork.band)
  const leftOut = countLeftOut(mask, excludedText)
  const artworkLeftOut = countLeftOut(mask, artwork.band)
  const weighed = withoutExcluded(mask, excluded)
  const owners = assignOwners(mask, boxes)
  const counted = countWhatWasWeighed(weighed, owners)
  const whatWasWeighed: Weighed = {
    level: look.level,
    mask: weighed,
    text: leftOutBoxes,
    differing: counted.differing,
    unattributed: counted.unattributed,
  }
  const tallies = tallyFrames({mask: weighed, owners, excluded, frames: look.frames.length})
  const readings = look.frames.flatMap((frame, at): readonly PairReading[] => {
    const tally = tallies[at]
    const box = boxes[at]
    if (tally === undefined || box === undefined || tally.pixels + tally.excluded === NOTHING) return []
    return [
      {
        level: look.level,
        target: frame.target,
        design: frame.design,
        box: frame.box,
        cut: cutAtItsOwnBox({inPage: box, frame}),
        pixels: tally.pixels,
        differing: tally.differing,
        excluded: look.text.read === 'boxes' && look.artwork.read === 'candidates' ? tally.excluded : null,
      },
    ]
  })
  const weighedPixels = countWeighed(mask, excluded)
  const leftOutSaid = sayWhatWasLeftOut(look, leftOut)
  const artworkSaid = sayWhatArtworkWasLeftOut({look, seen: artwork.seen, counted: artworkLeftOut})
  const halfAPixelSaid: LevelSubpixel = {
    level: look.level,
    at: look.at,
    read: readSubpixel({
      page: scaled.page.bitmap,
      design: scaled.design.bitmap,
      weighed,
      compare: input.compare,
    }),
  }
  if (weighedPixels === NOTHING)
    return {
      differences: [],
      readings,
      text: [leftOutSaid],
      artwork: [artworkSaid],
      subpixel: [halfAPixelSaid],
      weighed: [whatWasWeighed],
      unread: [{level: look.level, at: look.at, reason: sayNothingWasWeighed(pixels)}],
    }
  const rate = counted.differing / weighedPixels
  const tests = look.frames.length + weighedPixels
  const differences = claimDifferences({mask: weighed, frames: look.frames, boxes, owners, tallies}).flatMap(
    (claim): readonly LevelDifference[] => {
      const expectedByChance = readExpectedByChance({tests, pixels: claim.pixels, differing: claim.differing, rate})
      if (expectedByChance >= input.tolerances.reportWhenExpectedByChanceBelow) return []
      return [
        {
          level: look.level,
          target: claim.target,
          design: claim.design,
          box: unscaleBox(claim.box, look.origin, scale),
          expectedByChance,
        },
      ]
    },
  )
  return {
    differences,
    readings,
    text: [leftOutSaid],
    artwork: [artworkSaid],
    subpixel: [halfAPixelSaid],
    weighed: [whatWasWeighed],
    unread: [],
  }
}

export const readImageLevels = (input: {
  readonly looks: readonly Look[]
  readonly compare: Compare
  readonly tolerances: Tolerances
}): Looking =>
  input.looks.reduce((held, look) => {
    const looked = readLook({look, compare: input.compare, tolerances: input.tolerances})
    return {
      differences: [...held.differences, ...looked.differences],
      readings: [...held.readings, ...looked.readings],
      text: [...held.text, ...looked.text],
      artwork: [...held.artwork, ...looked.artwork],
      subpixel: [...held.subpixel, ...looked.subpixel],
      weighed: [...held.weighed, ...looked.weighed],
      unread: [...held.unread, ...looked.unread],
    }
  }, NOTHING_LOOKED)

const pairedFrames = (input: {
  readonly pairs: readonly Edge[]
  readonly dom: Tree<DomNode>
}): readonly {readonly frame: Framed; readonly page: DomNode; readonly pair: Edge}[] =>
  input.pairs.flatMap((pair) => {
    if (pair.kind !== 'fom-dom') return []
    const page = input.dom.byKey[pair.right.key]
    if (page === undefined) return []
    return [{frame: {target: pair.right, design: pair.left, box: page.box}, page, pair}]
  })

const unmeasuredPairs = (input: {readonly pairs: readonly Edge[]; readonly dom: Tree<DomNode>}): readonly Ref[] =>
  input.pairs.flatMap((pair) =>
    pair.kind === 'fom-dom' && input.dom.byKey[pair.right.key] === undefined ? [pair.right] : [],
  )

const readNode = <Node extends {readonly key: string}>(tree: Tree<Node>, key: string): Node | undefined =>
  tree.root.key === key ? tree.root : tree.byKey[key]

export type ExportBox = {readonly box: Box; readonly reads: 'ink' | 'bounding'}

const A_NODE_EXPORTS_AT_ITS_INK = 'ink'

const NO_INK_BOX_LEAVES_THE_BOUNDING_BOX = 'bounding'

const readExportBox = (node: FomNode): ExportBox =>
  node.ink === null
    ? {box: node.box, reads: NO_INK_BOX_LEAVES_THE_BOUNDING_BOX}
    : {box: node.ink, reads: A_NODE_EXPORTS_AT_ITS_INK}

export const readRegionExportBox = (input: {
  readonly fom: Tree<FomNode> | null
  readonly region: string
}): ExportBox | null => {
  const node = input.fom === null ? undefined : readNode(input.fom, input.region)
  return node === undefined ? null : readExportBox(node)
}

type DrawnText = {readonly box: Box; readonly stated: 'glyphs' | 'element'}

const sayWhatThePageGaveUp = (drawn: readonly DrawnText[]): string => {
  if (drawn.length === NOTHING) return NO_TEXT_ON_THE_PAGE
  return drawn.some((one) => one.stated === 'element') ? BOXES_OF_THE_ELEMENTS : GLYPHS_THE_PAGE_STATED
}

const readEveryNode = <Node extends {readonly children: readonly Node[]}>(node: Node): readonly Node[] => [
  node,
  ...node.children.flatMap(readEveryNode),
]

export const readTextRegions = (input: {
  readonly dom: Tree<DomNode>
  readonly fom: Tree<FomNode> | null
  readonly region: string
  readonly origin: Point
  readonly pageScale: number
  readonly designScale: number
}): TextRegions => {
  const tree = input.fom
  if (tree === null) return {read: 'unread', reason: DESIGN_UNREAD}
  const region = readNode(tree, input.region)
  if (region === undefined) return {read: 'unread', reason: REGION_UNSTATED}
  const designOrigin = readExportBox(region).box
  const drawn = Object.values(input.dom.byKey).flatMap((node): readonly DrawnText[] => {
    if (node.textBoxes !== null) return node.textBoxes.map((box) => ({box, stated: 'glyphs'}) as const)
    return node.text === null ? [] : [{box: node.box, stated: 'element'}]
  })
  const onThePage = drawn.map((one) => scaleBox(one.box, input.origin, input.pageScale))
  const inTheDesign = readEveryNode(region)
    .filter((node) => node.kind === TEXT_KIND)
    .map((node) => scaleBox(node.box, designOrigin, input.designScale))
  return {
    read: 'boxes',
    inPicture: [...onThePage, ...inTheDesign],
    reason: sayWhatThePageGaveUp(drawn),
  }
}

const WHY_ARTWORK_IS_LEFT_OUT =
  'because Figma rasterises a path its own way and the browser the operating system\u2019s, so a picture stated identically still differs at every contour, and what each side states about its artwork is compared in the artwork channel instead'

const AN_ASSET_A_DESCENDANT_DRAWS =
  'the box an element draws an asset into is its own box narrowed to every ancestor box it sits in, which is what a page states of an asset it sizes to the picture and clips to the box it paints into, and an element draws from an asset where it carries a mark of its own or where a descendant sharing that box to the pixel carries one, since a page commonly wraps the one picture it draws; a descendant over a part of the box and no more leaves the element it sits in no artwork of this channel. Where a page paints an asset outside an ancestor rather than being clipped by it, the narrowed box is the smaller of the two, so less of it is left out and never more'

const WHAT_THIS_CHANNEL_CANNOT_RANK =
  'Because this channel leaves pixels out only where the page states the design node\u2019s own box for the asset it draws there, how much it leaves out is a fact about how a page marks its artwork and not about how close that page is to the design: a build authored to the design\u2019s node boxes has more of its artwork recognised than one that draws the same pictures into boxes of its own, measured at 3580 pixels against 105 over two builds of one screen. differing is therefore not a figure to rank two builds of one design by while this channel is active. It ranks edits of one page, whose markup is the same on both readings, and it reports at every node what it left out and why.'

const THE_INTERIORS_THE_PAGE_DREW = `${AN_ASSET_A_DESCENDANT_DRAWS}. Of the interior of each box the page draws from an asset, and the design states artwork at, the comparison left out the pixels that sit on or beside a contour the design crop itself states and that the type channel had not already left out, and weighed every pixel of it that sits anywhere else: two rasterisers of one picture disagree along its ink and agree in its flat interiors, so what leaves the picture here is the ink the two of them draw differently, and what stays is every flat area, where a difference is a page drawing another picture, or the same picture at another scale, or a wrong colour. The interior is the page box inset by any stroke the design states inside it, so the edge it draws is still weighed, and nothing more of the nodes that hold them is left out, so what is painted behind that artwork is still weighed; and nothing at all is left out of a box the two sides state apart, or of one no pixel of the comparison falls in. Those pixels were left out ${WHY_ARTWORK_IS_LEFT_OUT}. ${WHAT_THIS_CHANNEL_CANNOT_RANK}`

const NO_ARTWORK_ON_THE_PAGE = `no node of the page region draws a box of its own from an asset, so nothing was left out of the comparison on either side and every pixel of whatever artwork the design states here was weighed, ${WHY_ARTWORK_IS_LEFT_OUT}. ${WHAT_THIS_CHANNEL_CANNOT_RANK}`

const ARTWORK_DESIGN_UNREAD =
  'the design side of this region was not read here, so no node of it is known to state artwork and nothing was left out of the comparison on either side'

const ARTWORK_REGION_UNSTATED =
  'the design states no node at the key this region names, so no node of it is known to state artwork and nothing was left out of the comparison on either side'

const TWO_BOXES_FOR_ONE_ARTWORK =
  'the two sides state two boxes for this artwork, so a crop cut at one of them pictures another place on the other side and there was no one interior of it to read against the contours the design states: every pixel of it was weighed, and the box itself is read as the size and the place the design states, not as a pixel this channel left out'

const NOTHING_OF_IT_WAS_READ =
  'the interior this artwork leaves once the stroke the design states inside it is left in holds no pixel of the comparison, so nothing of it was read against the contours the design states and every pixel of it was weighed'

const ARTWORK_KINDS: readonly FomKind[] = ['vector', 'image']

const BOTH_EDGES = 2

const HALF = 2

const AT_ONE_BOX_WITHIN = 1

type ImagePaint = Extract<FomPaint, {readonly layer: 'image'}>

const readImageFill = (node: FomNode): ImagePaint | null =>
  node.fills.reduce<ImagePaint | null>((held, fill) => held ?? (fill.layer === 'image' ? fill : null), null)

const paintsArtwork = (node: FomNode): boolean => ARTWORK_KINDS.includes(node.kind) || readImageFill(node) !== null

const statesOnlyArtwork = (node: FomNode): boolean =>
  paintsArtwork(node) || (node.children.length > NOTHING && node.children.every(statesOnlyArtwork))

const statedInsideStroke = (node: FomNode, scale: number): number => {
  const {stroke} = node
  if (stroke === null || stroke.paints.length === NOTHING || stroke.align === 'outside') return NOTHING
  return (stroke.align === 'inside' ? stroke.weight : stroke.weight / HALF) * scale
}

const insetBy = (box: Box, by: number): Box =>
  by <= NOTHING
    ? box
    : {
        x: box.x + by,
        y: box.y + by,
        w: Math.max(NOTHING, box.w - by * BOTH_EDGES),
        h: Math.max(NOTHING, box.h - by * BOTH_EDGES),
      }

const atOneBox = (page: Box, design: Box): boolean =>
  Math.abs(page.x - design.x) <= AT_ONE_BOX_WITHIN &&
  Math.abs(page.y - design.y) <= AT_ONE_BOX_WITHIN &&
  Math.abs(page.w - design.w) <= AT_ONE_BOX_WITHIN &&
  Math.abs(page.h - design.h) <= AT_ONE_BOX_WITHIN

const readArtworkAt = (input: {
  readonly frame: SideFrame
  readonly page: DomNode | undefined
  readonly design: FomNode | undefined
  readonly parents: Ancestry
  readonly origin: Point
  readonly pageScale: number
  readonly designScale: number
}): readonly ArtworkCandidate[] => {
  const {design, frame, page} = input
  if (page === undefined || design === undefined || !statesOnlyArtwork(design)) return []
  if (frame.inDesign.states !== 'box') return []
  const paints = scaleBox(boxItPaintsInto({node: page, parents: input.parents}), input.origin, input.pageScale)
  const mark = markDrawnOver({node: page, box: paints, parents: input.parents})
  if (mark === undefined) return []
  const inDesign = frame.inDesign.box
  const fill = readImageFill(design)
  return [
    {
      target: frame.target,
      design: frame.design,
      inPage: paints,
      inDesign,
      interior: insetBy(paints, statedInsideStroke(design, input.designScale)),
      drawn: {kind: mark.kind, source: mark.source, natural: mark.natural},
      stated: {kind: design.kind, source: fill?.source ?? null, fit: fill?.fit ?? null},
      boxes: atOneBox(paints, inDesign) ? 'one' : 'apart',
    },
  ]
}

const narrowedTo = (one: Box, within: Box): Box => {
  const x = Math.max(one.x, within.x)
  const y = Math.max(one.y, within.y)
  return {
    x,
    y,
    w: Math.max(NOTHING, Math.min(one.x + one.w, within.x + within.w) - x),
    h: Math.max(NOTHING, Math.min(one.y + one.h, within.y + within.h) - y),
  }
}

const boxItPaintsInto = (input: {readonly node: DomNode; readonly parents: Ancestry}): Box => {
  let box = input.node.box
  let above = input.parents.get(input.node.key)
  while (above !== undefined) {
    box = narrowedTo(box, above.box)
    above = input.parents.get(above.key)
  }
  return box
}

const markDrawnOver = (input: {
  readonly node: DomNode
  readonly box: Box
  readonly parents: Ancestry
}): Mark | undefined =>
  input.node.marks[NOTHING] ??
  input.node.children.reduce<Mark | undefined>(
    (held, child) =>
      held ??
      (atOneBox(boxItPaintsInto({node: child, parents: input.parents}), input.box)
        ? markDrawnOver({node: child, box: input.box, parents: input.parents})
        : undefined),
    undefined,
  )

export const readArtworkRegions = (input: {
  readonly frames: readonly SideFrame[]
  readonly dom: Tree<DomNode>
  readonly fom: Tree<FomNode> | null
  readonly region: string
  readonly origin: Point
  readonly pageScale: number
  readonly designScale: number
}): ArtworkRegions => {
  const tree = input.fom
  if (tree === null) return {read: 'unread', reason: ARTWORK_DESIGN_UNREAD}
  if (readNode(tree, input.region) === undefined) return {read: 'unread', reason: ARTWORK_REGION_UNSTATED}
  const parents = readDomParents(input.dom)
  const candidates = input.frames.flatMap((frame) =>
    readArtworkAt({
      frame,
      page: readNode(input.dom, frame.target.key),
      design: readNode(tree, frame.design.key),
      parents,
      origin: input.origin,
      pageScale: input.pageScale,
      designScale: input.designScale,
    }),
  )
  return {
    read: 'candidates',
    candidates,
    reason: candidates.length === NOTHING ? NO_ARTWORK_ON_THE_PAGE : THE_INTERIORS_THE_PAGE_DREW,
  }
}

type Banded = {
  readonly onTheContours: number
  readonly differing: number
  readonly weighed: number
  readonly apartFromTheContours: number
  readonly leftOutAsText: number
}

type BandPixel = 'text' | 'contour' | 'flat'

type BandTally = {
  onTheContours: number
  differing: number
  weighed: number
  apartFromTheContours: number
  leftOutAsText: number
}

const bandPixelAt = (input: {
  readonly design: Sized
  readonly marks: Uint8Array
  readonly text: Uint8Array
  readonly at: number
  readonly x: number
  readonly y: number
}): BandPixel => {
  if (input.text[input.at] === EXCLUDED) return 'text'
  return markedNear({marks: input.marks, within: input.design, x: input.x, y: input.y}) ? 'contour' : 'flat'
}

const countOneBandPixel = (input: {
  readonly tally: BandTally
  readonly where: BandPixel
  readonly differs: boolean
}): void => {
  const {differs, tally, where} = input
  if (where === 'text') {
    tally.leftOutAsText += STEP
    return
  }
  if (where === 'contour') {
    tally.onTheContours += STEP
    if (differs) tally.differing += STEP
    return
  }
  tally.weighed += STEP
  if (differs) tally.apartFromTheContours += STEP
}

const markTheContourBand = (input: {
  readonly mask: Mask
  readonly design: Sized
  readonly marks: Uint8Array
  readonly band: Uint8Array
  readonly text: Uint8Array
  readonly box: Box
}): Banded => {
  const {band, box, design, marks, mask, text} = input
  const tally: BandTally = {
    onTheContours: NOTHING,
    differing: NOTHING,
    weighed: NOTHING,
    apartFromTheContours: NOTHING,
    leftOutAsText: NOTHING,
  }
  for (let y = box.y; y < box.y + box.h; y += STEP)
    for (let x = box.x; x < box.x + box.w; x += STEP) {
      const at = y * mask.width + x
      const where = bandPixelAt({design, marks, text, at, x, y})
      if (where === 'contour') band[at] = EXCLUDED
      countOneBandPixel({tally, where, differs: mask.differs[at] !== NOTHING})
    }
  return tally
}

type ArtworkBand = {readonly band: Uint8Array; readonly seen: readonly ArtworkSeen[]}

const readArtworkBand = (input: {
  readonly artwork: ArtworkRegions
  readonly design: Bitmap
  readonly mask: Mask
  readonly text: Uint8Array
}): ArtworkBand => {
  const {artwork, mask} = input
  const band = new Uint8Array(mask.width * mask.height)
  if (artwork.read === 'unread' || artwork.candidates.length === NOTHING) return {band, seen: []}
  const {marks} = readProfile(input.design)
  const seen = artwork.candidates.map((candidate): ArtworkSeen => {
    if (candidate.boxes === 'apart') return {candidate, agrees: {read: 'unread', reason: TWO_BOXES_FOR_ONE_ARTWORK}}
    const box = clipTo(candidate.interior, mask)
    if (box.w <= NOTHING || box.h <= NOTHING)
      return {candidate, agrees: {read: 'unread', reason: NOTHING_OF_IT_WAS_READ}}
    return {
      candidate,
      agrees: {
        read: 'contours',
        ...markTheContourBand({mask, design: input.design, marks, band, text: input.text, box}),
      },
    }
  })
  return {band, seen}
}

const sayOneWasWeighedWhole = (seen: ArtworkSeen): string =>
  `${seen.candidate.design.key} against ${seen.candidate.target.key}: ${seen.agrees.read === 'unread' ? seen.agrees.reason : ''}`

const sayWhatWasWeighedInstead = (seen: readonly ArtworkSeen[]): string => {
  if (seen.length === NOTHING) return ''
  const whole = seen.filter((one) => one.agrees.read === 'unread')
  const apart = seen.reduce(
    (held, one) => held + (one.agrees.read === 'contours' ? one.agrees.apartFromTheContours : NOTHING),
    NOTHING,
  )
  const weighedWhole =
    whole.length === NOTHING
      ? ''
      : ` ${String(whole.length)} of them were weighed whole, among them ${whole.slice(NOTHING, FEW).map(sayOneWasWeighedWhole).join('; ')}.`
  return ` Over the ${String(seen.length)} boxes the page draws from an asset here, ${String(apart)} pixels the two sides differ in lie away from every contour the design states and were weighed.${weighedWhole}`
}

const sayWhatArtworkWasLeftOut = (input: {
  readonly look: Look
  readonly seen: readonly ArtworkSeen[]
  readonly counted: LeftOut
}): LevelArtworkLeftOut => {
  const {counted, look, seen} = input
  if (look.artwork.read === 'unread')
    return {level: look.level, at: look.at, left: 'unread', reason: look.artwork.reason}
  return {
    level: look.level,
    at: look.at,
    left: 'out',
    pixels: counted.pixels,
    differing: counted.differing,
    reason: `${look.artwork.reason}${sayWhatWasWeighedInstead(seen)}`,
    seen,
  }
}

export const readSideFrames = (input: {
  readonly paired: PairedFrames
  readonly origin: Point
  readonly pageScale: number
  readonly fom: Tree<FomNode> | null
  readonly region: string
  readonly designScale: number
}): SideFrames => {
  const tree = input.fom
  const region = tree === null ? undefined : readNode(tree, input.region)
  const unread = tree === null ? FRAMES_DESIGN_UNREAD : region === undefined ? FRAMES_REGION_UNSTATED : null
  const origin = region === undefined ? null : readExportBox(region).box
  const statedBy = (frame: Framed): DesignBox => {
    if (unread !== null || tree === null || origin === null) return {states: 'nothing', reason: unread ?? NODE_UNSTATED}
    const design = readNode(tree, frame.design.key)
    return design === undefined
      ? {states: 'nothing', reason: NODE_UNSTATED}
      : {states: 'box', box: scaleBox(design.box, origin, input.designScale), outside: paintedOutside(design)}
  }
  return {
    unmeasured: input.paired.unmeasured,
    carried: input.paired.carried,
    frames: input.paired.frames.map((frame) => ({
      target: frame.target,
      design: frame.design,
      box: frame.box,
      inPage: scaleBox(frame.box, input.origin, input.pageScale),
      inDesign: statedBy(frame),
    })),
  }
}

export const readPairedFrames = (input: {
  readonly pairs: readonly Edge[]
  readonly dom: Tree<DomNode>
}): PairedFrames => {
  const paired = pairedFrames(input)
  return {
    frames: paired.flatMap(({frame, pair}) => (anchorsItsPair(pair) ? [frame] : [])),
    unmeasured: unmeasuredPairs(input),
    carried: paired.flatMap(({frame, pair}) => (anchorsItsPair(pair) ? [] : [frame])),
  }
}

export const readAssetCandidates = (input: {
  readonly pairs: readonly Edge[]
  readonly dom: Tree<DomNode>
  readonly fom: Tree<FomNode>
}): readonly AssetCandidate[] =>
  pairedFrames(input).flatMap(({frame, page}): readonly AssetCandidate[] => {
    const design = input.fom.byKey[frame.design.key]
    const stated = design?.fills.find((fill) => fill.layer === 'image')
    const loaded = page.marks.find((mark) => PAINTED_MARKS.includes(mark.kind))
    if (stated === undefined || loaded === undefined || loaded.source === stated.source) return []
    return [{frame, stated: stated.source, loaded: loaded.source}]
  })
