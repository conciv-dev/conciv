export * as ImageMachine from './image-machine.js'
import {trim} from 'es-toolkit'
import {parse} from 'culori'
import type {Box} from '../model/design.js'
import type {Row} from '../model/check.js'
import type {Live, ShotsInput} from '../model/live.js'
import type {Transition} from '../machine-driver.js'
import {RasterMachine, type Bitmap} from '../raster/raster-machine.js'
import type {Tolerances} from '../tolerances.js'
import type {IdReads} from './id-tree-machine.js'
import type {LookMachine} from './look-machine.js'

type ShotNode = ShotsInput['nodes'][number]

type Size = {readonly w: number; readonly h: number}

export type Candidate = {
  readonly node: string
  readonly row: Row
  readonly asset: string
  readonly box: Box
  readonly found: string
  readonly shown: string | null
  readonly size: Size
  readonly shot: ShotNode
}

export type Picture = {readonly key: string; readonly url: string; readonly width: number; readonly height: number}

export type Pair = {readonly key: string; readonly a: Bitmap; readonly b: Bitmap}

export type Taken =
  | {readonly type: 'shot'; readonly image: Bitmap; readonly reference: Bitmap | null}
  | {readonly type: 'failed'; readonly error: string}

export type Ratio = {readonly node: string; readonly ratio: number}

export type ImageState = {
  readonly phase: 'files' | 'files.diff' | 'shots' | 'shots.diff' | 'screen' | 'screen.diff' | 'done'
  readonly candidates: readonly Candidate[]
  readonly pending: readonly Candidate[]
  readonly loaded: Readonly<Record<string, Bitmap | null>>
  readonly captured: Readonly<Record<string, number | null>>
  readonly rows: readonly Row[]
  readonly ratios: readonly Ratio[]
  readonly screen: Bitmap
  readonly scale: number
  readonly shots: Omit<ShotsInput, 'nodes'>
  readonly rules: Tolerances
}

export type ImageEvent =
  | {readonly type: 'pictures'; readonly loaded: Readonly<Record<string, Bitmap | null>>}
  | {readonly type: 'diffed'; readonly masks: Readonly<Record<string, Uint8Array>>}
  | {readonly type: 'shots'; readonly taken: readonly Taken[]}

export type ImageEffect =
  | {readonly type: 'pictures'; readonly pictures: readonly Picture[]}
  | {readonly type: 'diff'; readonly pairs: readonly Pair[]}
  | {readonly type: 'shots'; readonly input: ShotsInput}

export type ImageStep = Transition<ImageState, ImageEffect>

const IMAGE = 'image'
const INLINE_SVG = 'inline svg'
const NONE = 'none'
const SVG_EXT = '.svg'
const IMG = 'img'
const QUOTES = ['"', "'"]
const PAGE_BASE = 'http://page/'
const CHANNELS = 4
const ALPHA = 3
const OPAQUE = 255

export function pathFrom(url: string): string | null {
  const bare = trim(url, QUOTES)
  if (bare === '' || !URL.canParse(bare, PAGE_BASE)) return null
  return new URL(bare, PAGE_BASE).pathname
}

export function foundText(element: Live): string {
  const {image, background, border, gradient} = element.styles
  if (image === INLINE_SVG) return INLINE_SVG
  if (image !== '') return element.tag === IMG ? `<img src=${image}>` : `an image ${image}`
  const fill = parse(background)
  const painted = (fill !== undefined && (fill.alpha ?? 1) > 0) || border.width > 0 || gradient !== null
  return painted ? 'css shape' : NONE
}

function smaller(a: Size, b: Size): Size {
  if (b.w <= 0 || b.h <= 0) return a
  return a.w * a.h <= b.w * b.h ? a : {w: b.w, h: b.h}
}

function side(length: number): number {
  return Math.max(1, Math.round(length))
}

type Classified = {readonly type: 'pass'} | {readonly type: 'files'} | {readonly type: 'differs'}

function classify(shown: string, asset: string): Classified {
  const assetPath = pathFrom(asset)
  if (shown === INLINE_SVG)
    return assetPath !== null && assetPath.toLowerCase().endsWith(SVG_EXT) ? {type: 'pass'} : {type: 'differs'}
  const shownPath = pathFrom(shown)
  if (shownPath === null) return {type: 'differs'}
  if (shownPath === assetPath) return {type: 'pass'}
  return {type: 'files'}
}

export function candidates(looks: readonly LookMachine.Look[], reads: IdReads): Candidate[] {
  return looks.flatMap((look) => {
    const element = reads.of(look.node)[0]
    const named = reads.named(look.node)
    const {asset} = look
    if (asset === null || element === undefined || named.selector === null) return []
    const found = foundText(element)
    const background = look.image && look.fillKind !== IMAGE
    const row: Row = {
      node: look.node,
      id: named.id ?? look.node,
      name: look.name,
      selector: named.selector,
      source: named.source,
      confidence: named.confidence ?? 0,
      margin: named.margin ?? 0,
      kind: IMAGE,
      text: `wrong image at [${look.node}]: ${asset} expected${background ? ' as the background' : ''}, ${found}`,
      magnitude: 'paint',
      property: IMAGE,
      expected: asset,
      actual: found,
    }
    const decided = classify(element.styles.image, asset)
    if (decided.type === 'pass') return []
    return [
      {
        node: look.node,
        row,
        asset,
        box: element.box,
        found,
        shown: decided.type === 'files' ? element.styles.image : null,
        size: smaller({w: look.w, h: look.h}, element.box),
        shot: {selector: named.selector, width: side(look.w), height: side(look.h), scale: 1, reference: asset},
      },
    ]
  })
}

export function startImages(input: {
  readonly candidates: readonly Candidate[]
  readonly screen: Bitmap
  readonly scale: number
  readonly shots: Omit<ShotsInput, 'nodes'>
  readonly rules: Tolerances
}): ImageStep {
  return filesStep({
    phase: 'files',
    candidates: input.candidates,
    pending: [],
    loaded: {},
    captured: {},
    rows: [],
    ratios: [],
    screen: input.screen,
    scale: input.scale,
    shots: input.shots,
    rules: input.rules,
  })
}

function fileSize(candidate: Candidate, rules: Tolerances) {
  return {
    width: Math.max(1, Math.round(candidate.size.w * rules.assetScale)),
    height: Math.max(1, Math.round(candidate.size.h * rules.assetScale)),
  }
}

function filesStep(state: ImageState): ImageStep {
  const compared = state.candidates.filter((candidate) => candidate.shown !== null)
  if (compared.length === 0) return shotsStep({...state, pending: state.candidates})
  const pictures = compared.flatMap((candidate) => {
    const size = fileSize(candidate, state.rules)
    return [
      {key: `${candidate.node}/shown`, url: candidate.shown ?? '', ...size},
      {key: `${candidate.node}/asset`, url: candidate.asset, ...size},
    ]
  })
  return {state: {...state, phase: 'files'}, effects: [{type: 'pictures', pictures}]}
}

function inkShare(mask: Uint8Array, inked: (index: number) => boolean): number {
  const painted = mask.reduce(
    (sums, wrong, index) => (wrong === 0 && !inked(index) ? sums : {seen: sums.seen + 1, wrong: sums.wrong + wrong}),
    {seen: 0, wrong: 0},
  )
  return painted.seen === 0 ? 0 : painted.wrong / painted.seen
}

function alphaAt(bitmap: Bitmap, index: number): number {
  return bitmap.data[index * CHANNELS + ALPHA] ?? 0
}

function filesDiff(state: ImageState, loaded: Readonly<Record<string, Bitmap | null>>): ImageStep {
  const pairs = state.candidates.flatMap((candidate) => {
    const a = loaded[`${candidate.node}/shown`]
    const b = loaded[`${candidate.node}/asset`]
    return a === undefined || a === null || b === undefined || b === null ? [] : [{key: candidate.node, a, b}]
  })
  if (pairs.length === 0) return shotsStep({...state, pending: state.candidates})
  return {state: {...state, phase: 'files.diff', loaded}, effects: [{type: 'diff', pairs}]}
}

function filesJudged(state: ImageState, masks: Readonly<Record<string, Uint8Array>>): ImageStep {
  const same = (candidate: Candidate) => {
    const mask = masks[candidate.node]
    const a = state.loaded[`${candidate.node}/shown`]
    const b = state.loaded[`${candidate.node}/asset`]
    if (mask === undefined || a === undefined || a === null || b === undefined || b === null) return false
    const share = inkShare(mask, (index) => alphaAt(a, index) > 0 || alphaAt(b, index) > 0)
    return share <= state.rules.segmentImageShare
  }
  return shotsStep({...state, pending: state.candidates.filter((candidate) => !same(candidate))})
}

function shotsStep(state: ImageState): ImageStep {
  const direct = state.pending.filter((candidate) => candidate.found === NONE)
  const shot = state.pending.filter((candidate) => candidate.found !== NONE)
  const next = {...state, rows: [...state.rows, ...direct.map((candidate) => candidate.row)], pending: shot}
  if (shot.length === 0) return finished(next)
  return {
    state: {...next, phase: 'shots'},
    effects: [{type: 'shots', input: {...state.shots, nodes: shot.map((candidate) => candidate.shot)}}],
  }
}

function shotsTaken(state: ImageState, taken: readonly Taken[]): ImageStep {
  const read = state.pending.map((candidate, index) => ({
    candidate,
    taken: taken[index] ?? {type: 'failed', error: 'no capture came back'},
  }))
  const failed = read.flatMap(({candidate, taken: each}) =>
    each.type === 'failed' ? [{...candidate.row, text: `could not capture [${candidate.node}]: ${each.error}`}] : [],
  )
  const pairs = read.flatMap(({candidate, taken: each}) =>
    each.type === 'failed' || each.reference === null ? [] : [{key: candidate.node, a: each.image, b: each.reference}],
  )
  const references = Object.fromEntries(
    read.flatMap(({candidate, taken: each}) =>
      each.type === 'failed' ? [] : [[candidate.node, each.reference] as const],
    ),
  )
  const next: ImageState = {
    ...state,
    rows: [...state.rows, ...failed],
    pending: read.flatMap(({candidate, taken: each}) => (each.type === 'failed' ? [] : [candidate])),
    loaded: references,
  }
  if (pairs.length === 0) return screenStep({...next, captured: {}})
  return {state: {...next, phase: 'shots.diff'}, effects: [{type: 'diff', pairs}]}
}

function shotsJudged(state: ImageState, masks: Readonly<Record<string, Uint8Array>>): ImageStep {
  const captured = Object.fromEntries(
    state.pending.map((candidate) => {
      const mask = masks[candidate.node]
      const reference = state.loaded[candidate.node]
      if (mask === undefined || reference === undefined || reference === null) return [candidate.node, null] as const
      return [candidate.node, inkShare(mask, (index) => alphaAt(reference, index) > 0)] as const
    }),
  )
  return screenStep({...state, captured})
}

function screenBox(state: ImageState, candidate: Candidate): Box {
  const {box} = candidate
  return {x: box.x * state.scale, y: box.y * state.scale, w: box.w * state.scale, h: box.h * state.scale}
}

function screenStep(state: ImageState): ImageStep {
  const passed = state.pending.filter((candidate) => {
    const share = state.captured[candidate.node]
    return share !== undefined && share !== null && share <= state.rules.segmentImageShare
  })
  const ratios = passed.flatMap((candidate) => {
    const share = state.captured[candidate.node]
    return share === undefined || share === null ? [] : [{node: candidate.node, ratio: share}]
  })
  const rest = state.pending.filter((candidate) => !passed.includes(candidate))
  const pictures = rest.flatMap((candidate) => {
    const live = RasterMachine.crop(state.screen, screenBox(state, candidate))
    if (live.width === 0 || live.height === 0) return []
    return [{key: candidate.node, url: candidate.asset, width: live.width, height: live.height}]
  })
  const next = {...state, ratios: [...state.ratios, ...ratios], pending: rest}
  if (pictures.length === 0) return settled(next, {})
  return {state: {...next, phase: 'screen'}, effects: [{type: 'pictures', pictures}]}
}

export function laid(live: Bitmap, ink: Bitmap): Bitmap {
  const data = live.data.map((value, index) => {
    if (index % CHANNELS === ALPHA) return OPAQUE
    const alpha = (ink.data[index - (index % CHANNELS) + ALPHA] ?? 0) / OPAQUE
    return Math.round((ink.data[index] ?? 0) * alpha + value * (1 - alpha))
  })
  return {width: live.width, height: live.height, data}
}

function screenDiff(state: ImageState, loaded: Readonly<Record<string, Bitmap | null>>): ImageStep {
  const pairs = state.pending.flatMap((candidate) => {
    const ink = loaded[candidate.node]
    if (ink === undefined || ink === null) return []
    const live = RasterMachine.crop(state.screen, screenBox(state, candidate))
    return [{key: candidate.node, a: live, b: laid(live, ink)}]
  })
  if (pairs.length === 0) return settled(state, {})
  return {state: {...state, phase: 'screen.diff', loaded}, effects: [{type: 'diff', pairs}]}
}

function settled(state: ImageState, masks: Readonly<Record<string, Uint8Array>>): ImageStep {
  const judged = state.pending.map((candidate) => {
    const mask = masks[candidate.node]
    const ink = state.loaded[candidate.node]
    const onScreen =
      mask === undefined || ink === undefined || ink === null
        ? null
        : inkShare(mask, (index) => alphaAt(ink, index) > 0)
    const captured = state.captured[candidate.node] ?? null
    const ratio = onScreen !== null && onScreen <= state.rules.screenImageShare ? onScreen : captured
    return {candidate, ratio}
  })
  return finished({
    ...state,
    pending: [],
    rows: [
      ...state.rows,
      ...judged.flatMap(({candidate, ratio}) =>
        ratio === null || ratio > state.rules.segmentImageShare ? [candidate.row] : [],
      ),
    ],
    ratios: [
      ...state.ratios,
      ...judged.flatMap(({candidate, ratio}) => (ratio === null ? [] : [{node: candidate.node, ratio}])),
    ],
  })
}

function finished(state: ImageState): ImageStep {
  return {state: {...state, phase: 'done'}, effects: []}
}

export function imageTransition(state: ImageState, event: ImageEvent): ImageStep {
  if (state.phase === 'files' && event.type === 'pictures') return filesDiff(state, event.loaded)
  if (state.phase === 'files.diff' && event.type === 'diffed') return filesJudged(state, event.masks)
  if (state.phase === 'shots' && event.type === 'shots') return shotsTaken(state, event.taken)
  if (state.phase === 'shots.diff' && event.type === 'diffed') return shotsJudged(state, event.masks)
  if (state.phase === 'screen' && event.type === 'pictures') return screenDiff(state, event.loaded)
  if (state.phase === 'screen.diff' && event.type === 'diffed') return settled(state, event.masks)
  return {state, effects: []}
}
