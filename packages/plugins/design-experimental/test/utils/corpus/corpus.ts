import {existsSync} from 'node:fs'
import {readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {z} from 'zod'
import {
  readReflowStatement,
  ReflowStatementSchema,
  type AutoLayout,
  type CssomNode,
  type DomNode,
  type FomAnchor,
  type FomConstraints,
  type FomGrowth,
  type FomKind,
  type FomEffect,
  type FomNode,
  type FomShadow,
  type FomSizing,
  type FomStroke,
  type FomStrokeAlign,
  type Mark,
} from '../../../src/model/nodes.js'
import {readCornersBy, statesACorner, type Corner, type Corners, type Insets} from '../../../src/model/geometry.js'
import type {Color, FomPaint, FomPaintStop} from '../../../src/model/paint.js'
import type {Tree} from '../../../src/model/tree.js'
import {readTextCase, type TextRun} from '../../../src/model/typography.js'
import type {GoldLink, LabelledPage} from '../bench/service.js'
import {mintFingerprint} from '../../../src/model/fingerprint.js'
import {createRaster, readPng, writePng} from '../../../src/raster/raster.js'

const BoxSchema = z.object({x: z.number(), y: z.number(), w: z.number(), h: z.number()})

const DomRowSchema = z.object({
  i: z.number().int().nonnegative(),
  parent: z.number().int().nullable(),
  tag: z.string(),
  text: z.string(),
  all: z.string(),
  box: BoxSchema,
  img: z.boolean(),
  kids: z.number().int().nonnegative(),
  truth: z.string().nullable(),
  also: z.array(z.string()).optional(),
  bg: z.string().optional(),
  color: z.string().optional(),
})

const DomFileSchema = z.union([
  z.array(DomRowSchema),
  z.object({dom: z.array(DomRowSchema), removed: z.array(z.string())}),
])

const FillSchema = z.object({
  type: z.string(),
  color: z.string().optional(),
  opacity: z.number().optional(),
  stops: z
    .array(z.union([z.object({at: z.number(), color: z.string(), opacity: z.number().optional()}), z.string()]))
    .optional(),
  handles: z.array(z.array(z.number())).optional(),
})

const EffectRowSchema = z.object({
  type: z.string(),
  x: z.number().optional(),
  y: z.number().optional(),
  blur: z.number().optional(),
  spread: z.number().optional(),
  color: z.string().optional(),
  opacity: z.number().optional(),
})

const StrokeSidesSchema = z.tuple([z.number(), z.number(), z.number(), z.number()])

const CornerRadiiSchema = z.tuple([z.number(), z.number(), z.number(), z.number()])

const FontSchema = z.object({
  size: z.number(),
  family: z.string(),
  style: z.string().optional(),
  lineHeight: z.object({unit: z.string(), value: z.number().optional()}).optional(),
  letterSpacing: z.object({unit: z.string(), value: z.number().optional()}).optional(),
  case: z.string().optional(),
})

const LayoutSchema = z.object({
  mode: z.string(),
  gap: z.union([z.number(), z.string()]),
  pad: z.array(z.union([z.number(), z.string()])).optional(),
  wrap: z.string().optional(),
  primaryAlign: z.string().optional(),
  counterAlign: z.string().optional(),
})

const SizingSchema = z.object({h: z.string(), v: z.string()})

const ConstraintsSchema = z.object({horizontal: z.string(), vertical: z.string()})

const FomRowSchema = z.object({
  id: z.string().min(1),
  type: z.string(),
  name: z.string(),
  within: z.string().nullable(),
  box: BoxSchema,
  fills: z.array(FillSchema).optional(),
  strokes: z.array(FillSchema).optional(),
  strokeWeight: z.number().optional(),
  strokeAlign: z.string().optional(),
  strokeSides: StrokeSidesSchema.optional(),
  radius: z.union([z.number(), CornerRadiiSchema]).optional(),
  effects: z.array(EffectRowSchema).optional(),
  opacity: z.number().optional(),
  image: z.boolean().optional(),
  crop: z.boolean().optional(),
  text: z.string().optional(),
  font: FontSchema.optional(),
  layout: LayoutSchema.optional(),
  reflow: ReflowStatementSchema.optional(),
  sizing: SizingSchema.optional(),
  constraints: ConstraintsSchema.optional(),
  clips: z.boolean().optional(),
  grow: z.number().optional(),
})

const FomFileSchema = z.object({nodes: z.array(FomRowSchema)})

type DomRow = z.infer<typeof DomRowSchema>

type FomRow = z.infer<typeof FomRowSchema>

const UNMEASURED = 0
const UNREAD = null

const SHAPE_KINDS: Readonly<Record<string, FomKind>> = {
  FRAME: 'frame',
  COMPONENT: 'component',
  INSTANCE: 'instance',
  GROUP: 'group',
  BOOLEAN_OPERATION: 'group',
  TEXT: 'text',
  VECTOR: 'vector',
  LINE: 'vector',
  RECTANGLE: 'vector',
  ELLIPSE: 'vector',
}

const RASTERISABLE: readonly string[] = ['RECTANGLE', 'ELLIPSE', 'VECTOR']

const readFomKind = (row: FomRow): FomKind =>
  row.image === true && RASTERISABLE.includes(row.type) ? 'image' : (SHAPE_KINDS[row.type] ?? 'group')

const WEIGHTS: Readonly<Record<string, number>> = {
  thin: 100,
  extralight: 200,
  light: 300,
  regular: 400,
  book: 400,
  medium: 500,
  semibold: 600,
  bold: 700,
  extrabold: 800,
  black: 900,
}

const readWeight = (style: string | undefined): number => {
  const word = (style ?? '').toLowerCase().replace(/[^a-z]+/g, '')
  return WEIGHTS[word] ?? 400
}

const readTextRun = (row: FomRow): TextRun | null => {
  if (row.text === undefined || row.font === undefined) return null
  const {font} = row
  const letterSpacing = font.letterSpacing
  return {
    content: row.text,
    case: readTextCase(font.case),
    typography: {
      family: font.family,
      weight: readWeight(font.style),
      size: font.size,
      lineHeight: font.lineHeight?.unit === 'PIXELS' ? (font.lineHeight.value ?? font.size) : font.size,
      letterSpacing:
        letterSpacing?.value === undefined
          ? 0
          : letterSpacing.unit === 'PERCENT'
            ? (letterSpacing.value * font.size) / 100
            : letterSpacing.value,
      capHeight: UNREAD,
      baseline: UNREAD,
    },
  }
}

const CHANNELS = 3

const readColor = (hex: string | undefined, opacity: number | undefined): Color | null => {
  const digits = (hex ?? '').replace('#', '')
  if (digits.length !== CHANNELS * 2) return null
  const channel = (at: number) => Number.parseInt(digits.slice(at * 2, at * 2 + 2), 16)
  return {r: channel(0), g: channel(1), b: channel(2), a: opacity ?? 1, token: null}
}

const DEGREES = 180

const readAngle = (handles: readonly (readonly number[])[] | undefined): number => {
  const [from, to] = handles ?? []
  if (!from || !to) return 0
  const [fromX = 0, fromY = 0] = from
  const [toX = 0, toY = 0] = to
  return (Math.atan2(toY - fromY, toX - fromX) * DEGREES) / Math.PI
}

const readStops = (stops: NonNullable<z.infer<typeof FillSchema>['stops']>): readonly FomPaintStop[] =>
  stops.flatMap((stop) => {
    if (typeof stop === 'string') return []
    const color = readColor(stop.color, stop.opacity)
    return color === null ? [] : [{color, at: stop.at}]
  })

const readPaint = (fill: z.infer<typeof FillSchema>): readonly FomPaint[] => {
  if (fill.type === 'solid') {
    const color = readColor(fill.color, fill.opacity)
    return color === null ? [] : [{layer: 'solid', color}]
  }
  if (fill.type === 'linear-gradient' && fill.stops !== undefined)
    return [{layer: 'gradient', angle: readAngle(fill.handles), stops: readStops(fill.stops)}]
  return []
}

const STROKE_ALIGNS: Readonly<Record<string, FomStrokeAlign>> = {
  INSIDE: 'inside',
  CENTER: 'center',
  OUTSIDE: 'outside',
}

const SHADOW_LAYERS: Readonly<Record<string, FomShadow['layer']>> = {
  drop_shadow: 'drop-shadow',
  inner_shadow: 'inner-shadow',
}

const BLUR_LAYERS: Readonly<Record<string, 'layer-blur' | 'background-blur'>> = {
  layer_blur: 'layer-blur',
  background_blur: 'background-blur',
}

const readStrokeSides = (row: FomRow): Insets | null => {
  const held = row.strokeSides
  if (held === undefined) return null
  const [top, right, bottom, left] = held
  return {top, right, bottom, left}
}

const CORNER_AT: Readonly<Record<Corner, number>> = {'top-left': 0, 'top-right': 1, 'bottom-right': 2, 'bottom-left': 3}

const readCorners = (row: FomRow): Corners | null => {
  const held = row.radius
  if (held === undefined) return null
  if (typeof held === 'number') return readCornersBy(() => held)
  const stated = readCornersBy((corner) => held[CORNER_AT[corner]] ?? null)
  return statesACorner(stated) ? stated : null
}

const readStroke = (row: FomRow): FomStroke | null => {
  const paints = (row.strokes ?? []).flatMap(readPaint)
  if (paints.length === UNMEASURED) return null
  const sides = readStrokeSides(row)
  const weight = row.strokeWeight ?? UNMEASURED
  const draws = weight > UNMEASURED || (sides !== null && Object.values(sides).some((side) => side > UNMEASURED))
  if (!draws) return null
  return {align: STROKE_ALIGNS[row.strokeAlign ?? ''] ?? 'inside', weight, sides, paints}
}

const readEffect = (effect: z.infer<typeof EffectRowSchema>): readonly FomEffect[] => {
  const shadow = SHADOW_LAYERS[effect.type]
  if (shadow !== undefined) {
    const color = readColor(effect.color, effect.opacity)
    return color === null
      ? []
      : [
          {
            layer: shadow,
            x: effect.x ?? UNMEASURED,
            y: effect.y ?? UNMEASURED,
            blur: effect.blur ?? UNMEASURED,
            spread: effect.spread ?? UNMEASURED,
            color,
          },
        ]
  }
  const blur = BLUR_LAYERS[effect.type]
  return blur === undefined ? [] : [{layer: blur, radius: effect.blur ?? UNMEASURED}]
}

const readEffects = (row: FomRow): readonly FomEffect[] => (row.effects ?? []).flatMap(readEffect)
const CROPPED_FIT = 'cover'

const readImagePaint = (row: FomRow): readonly FomPaint[] =>
  row.image === true && row.crop === true ? [{layer: 'image', source: '', fit: CROPPED_FIT, repeat: false}] : []

const AXES: Readonly<Record<string, AutoLayout['axis']>> = {HORIZONTAL: 'row', VERTICAL: 'column'}

const ALIGNS: Readonly<Record<string, AutoLayout['align']>> = {
  MIN: 'start',
  CENTER: 'center',
  MAX: 'end',
  BASELINE: 'baseline',
  STRETCH: 'stretch',
}

const JUSTIFIES: Readonly<Record<string, AutoLayout['justify']>> = {
  MIN: 'start',
  CENTER: 'center',
  MAX: 'end',
  SPACE_BETWEEN: 'between',
}

const EDGES = 4

const SPREAD = 'space-between'

const NUMERIC = /^-?\d+(?:\.\d+)?$/

type Stated =
  | {readonly reads: 'length'; readonly px: number}
  | {readonly reads: 'spread'}
  | {readonly reads: 'unreadable'}

const readStated = (value: number | string): Stated => {
  if (typeof value === 'number') return Number.isFinite(value) ? {reads: 'length', px: value} : {reads: 'unreadable'}
  const spoken = value.trim()
  if (spoken.replace(/[\s_-]+/g, '-').toLowerCase() === SPREAD) return {reads: 'spread'}
  return NUMERIC.test(spoken) ? {reads: 'length', px: Number(spoken)} : {reads: 'unreadable'}
}

const readLength = (value: number | string): number | null => {
  const stated = readStated(value)
  return stated.reads === 'length' ? stated.px : null
}

const readPadding = (pad: readonly (number | string)[] | undefined): Insets | null => {
  if (pad?.length !== EDGES) return null
  const [top, right, bottom, left] = pad.map(readLength)
  if (top === undefined || right === undefined || bottom === undefined || left === undefined) return null
  if (top === null || right === null || bottom === null || left === null) return null
  return {top, right, bottom, left}
}

const readAutoLayout = (row: FomRow): AutoLayout | null => {
  const {layout} = row
  if (layout === undefined) return null
  const axis = AXES[layout.mode]
  if (axis === undefined) return null
  const stated = readStated(layout.gap)
  return {
    axis,
    gap: stated.reads === 'length' ? stated.px : null,
    padding: readPadding(layout.pad),
    align: ALIGNS[layout.counterAlign ?? ''] ?? 'start',
    justify: stated.reads === 'spread' ? 'between' : (JUSTIFIES[layout.primaryAlign ?? ''] ?? 'start'),
    wrap: layout.wrap === 'WRAP',
    grow: (row.grow ?? 0) > 0,
  }
}

const GROWTHS: Readonly<Record<string, FomGrowth>> = {FIXED: 'fixed', HUG: 'hug', FILL: 'fill'}

const readSizing = (row: FomRow): FomSizing | null => {
  const h = GROWTHS[row.sizing?.h ?? ''] ?? null
  const v = GROWTHS[row.sizing?.v ?? ''] ?? null
  return h === null && v === null ? null : {h, v}
}

const ANCHORS: Readonly<Record<string, FomAnchor>> = {
  MIN: 'min',
  LEFT: 'min',
  TOP: 'min',
  MAX: 'max',
  RIGHT: 'max',
  BOTTOM: 'max',
  CENTER: 'center',
  SCALE: 'scale',
  STRETCH: 'stretch',
}

const readConstraints = (row: FomRow): FomConstraints | null => {
  const horizontal = ANCHORS[row.constraints?.horizontal ?? '']
  const vertical = ANCHORS[row.constraints?.vertical ?? '']
  return horizontal === undefined || vertical === undefined ? null : {horizontal, vertical}
}

const readMarks = (row: DomRow): readonly Mark[] =>
  row.img ? [{kind: 'image', source: '', natural: {w: UNMEASURED, h: UNMEASURED}, decorative: false}] : []

const childrenIndex = <Row>(
  rows: readonly Row[],
  readKey: (row: Row) => string,
  readParent: (row: Row) => string | null,
) => {
  const known = new Set(rows.map(readKey))
  const byParent = new Map<string, Row[]>()
  const roots: Row[] = []
  for (const row of rows) {
    const parent = readParent(row)
    if (parent === null || !known.has(parent) || parent === readKey(row)) {
      roots.push(row)
      continue
    }
    const siblings = byParent.get(parent)
    if (siblings) siblings.push(row)
    else byParent.set(parent, [row])
  }
  return {byParent, roots}
}

const growTree = <Row, N>(input: {
  readonly rows: readonly Row[]
  readonly readKey: (row: Row) => string
  readonly readParent: (row: Row) => string | null
  readonly build: (row: Row, children: readonly N[]) => N
}): Tree<N> => {
  const {byParent, roots} = childrenIndex(input.rows, input.readKey, input.readParent)
  const byKey: Record<string, N> = {}
  const grow = (row: Row): N => {
    const children = (byParent.get(input.readKey(row)) ?? []).map(grow)
    const node = input.build(row, children)
    byKey[input.readKey(row)] = node
    return node
  }
  const [only, ...rest] = roots
  if (only === undefined || rest.length > 0) throw new Error('a corpus side needs exactly one root node')
  return {root: grow(only), byKey}
}

const fomTree = (rows: readonly FomRow[]): Tree<FomNode> =>
  growTree<FomRow, FomNode>({
    rows,
    readKey: (row) => row.id,
    readParent: (row) => row.within,
    build: (row, children) => {
      const content = {
        name: row.name,
        kind: readFomKind(row),
        box: row.box,
        clips: row.clips ?? false,
        radius: readCorners(row),
        text: readTextRun(row),
        fills: [...(row.fills ?? []).flatMap(readPaint), ...readImagePaint(row)],
        stroke: readStroke(row),
        effects: readEffects(row),
        opacity: row.opacity ?? null,
        autoLayout: readAutoLayout(row),
        reflow: readReflowStatement(row.reflow),
        sizing: readSizing(row),
        constraints: readConstraints(row),
        variables: {},
        variants: {},
      }
      return {key: row.id, fingerprint: mintFingerprint(content), ...content, children}
    },
  })

const rowKey = (row: DomRow): string => String(row.i)

const domTree = (rows: readonly DomRow[]): Tree<DomNode> =>
  growTree<DomRow, DomNode>({
    rows,
    readKey: rowKey,
    readParent: (row) => (row.parent === null ? null : String(row.parent)),
    build: (row, children) => {
      const content = {
        tag: row.tag,
        box: row.box,
        text: row.text === '' ? null : row.text,
        rendered: row.all === '' ? null : row.all,
        marks: readMarks(row),
        role: null,
        label: null,
      }
      return {
        key: rowKey(row),
        fingerprint: mintFingerprint(content),
        ...content,
        textBoxes: null,
        children,
      }
    },
  })

const readStatedFills = (row: DomRow): Readonly<Record<string, string>> => ({
  ...(row.bg === undefined ? {} : {'background-color': row.bg}),
  ...(row.color === undefined ? {} : {color: row.color}),
})

const cssomTree = (rows: readonly DomRow[]): Tree<CssomNode> => {
  const byKey: Record<string, CssomNode> = {}
  for (const row of rows)
    byKey[rowKey(row)] = {
      key: rowKey(row),
      fingerprint: null,
      declarations: [],
      properties: readStatedFills(row),
      container: null,
    }
  const {roots} = childrenIndex(rows, rowKey, (row) => (row.parent === null ? null : String(row.parent)))
  const [only, ...rest] = roots
  const root = only === undefined ? undefined : byKey[rowKey(only)]
  if (root === undefined || rest.length > 0) throw new Error('a corpus page side needs exactly one root node')
  return {root, byKey}
}

const hasArea = (row: FomRow) => row.box.w > 0 && row.box.h > 0

const readGold = (input: {readonly rows: readonly DomRow[]; readonly fom: readonly FomRow[]}): readonly GoldLink[] => {
  const placed = new Set(input.fom.filter(hasArea).map((row) => row.id))
  const claimed = new Set<string>()
  const links: GoldLink[] = []
  for (const row of input.rows)
    for (const id of [...(row.truth === null ? [] : [row.truth]), ...(row.also ?? [])]) {
      if (claimed.has(id) || !placed.has(id)) continue
      claimed.add(id)
      links.push({left: {model: 'fom', key: id}, right: {model: 'dom', key: rowKey(row)}, claim: 'defended'})
    }
  return links
}

export const CORPUS_PAGES: readonly {readonly page: string; readonly design: string}[] = [
  {page: 'chal1-figma', design: 'figma-tagged-nodes'},
  {page: 'chal1-figma-div', design: 'figma-tagged-nodes'},
  {page: 'chal1-figma2', design: 'figma2-nodes'},
  {page: 'chal1-figma3', design: 'figma3-tagged-nodes'},
  {page: 'chal1-figma4', design: 'figma4-tagged-nodes'},
  {page: 'tag2-figma4-3', design: 'figma4-tagged-nodes'},
  {page: 'tag2-figma4-3-div', design: 'figma4-tagged-nodes'},
  {page: 'tag2-figma5-2', design: 'figma5-tagged-nodes'},
  {page: 'tag2-figma5-2-div', design: 'figma5-tagged-nodes'},
]

const CORPUS_UNDER = 'test/fixtures/corpus/'

const UP = '../'

const DEPTHS = [2, 1, 3, 4, 5, 6]

export const fixturesAt = (under: string): string => {
  for (const depth of DEPTHS) {
    const held = fileURLToPath(new URL(UP.repeat(depth) + under, import.meta.url))
    if (existsSync(held)) return held
  }
  return fileURLToPath(new URL(UP.repeat(DEPTHS[0] ?? 2) + under, import.meta.url))
}

export const corpusDirectory = fixturesAt(CORPUS_UNDER)

const readJson = async (file: string): Promise<unknown> => JSON.parse(await readFile(corpusDirectory + file, 'utf8'))

const readDomRows = async (page: string): Promise<readonly DomRow[]> => {
  const parsed = DomFileSchema.parse(await readJson(`${page}-dom.json`))
  return Array.isArray(parsed) ? parsed : parsed.dom
}

const readFomRows = async (design: string): Promise<readonly FomRow[]> =>
  FomFileSchema.parse(await readJson(`${design}.json`)).nodes

const SHOTS_UNDER = 'shots/'

const recordedShotFile = (name: string): string => `${corpusDirectory}${SHOTS_UNDER}${name}.png`

export const loadRecordedShot = async (name: string): Promise<Uint8Array> =>
  new Uint8Array(await readFile(recordedShotFile(name)))

export const loadRecordedShotShortened = async (input: {
  readonly name: string
  readonly height: number
}): Promise<Uint8Array> => {
  const read = readPng(await loadRecordedShot(input.name))
  if (read === null) throw new Error(`the recording ${input.name} is not a PNG`)
  return writePng(createRaster(read).crop({x: 0, y: 0, w: read.width, h: input.height}))
}

export const readFomDocument = (document: unknown): Tree<FomNode> => fomTree(FomFileSchema.parse(document).nodes)

export const loadDesignTree = async (design: string): Promise<Tree<FomNode>> => fomTree(await readFomRows(design))

export const loadPageSides = async (
  page: string,
): Promise<{readonly dom: Tree<DomNode>; readonly styles: Tree<CssomNode>}> => {
  const rows = await readDomRows(page)
  return {dom: domTree(rows), styles: cssomTree(rows)}
}

export const loadCorpusPage = async (entry: {
  readonly page: string
  readonly design: string
}): Promise<LabelledPage> => {
  const rows = await readDomRows(entry.page)
  const fom = await readFomRows(entry.design)
  return {
    page: entry.page,
    kind: 'fom-dom',
    left: fomTree(fom),
    right: domTree(rows),
    styles: cssomTree(rows),
    gold: readGold({rows, fom}),
  }
}

export const loadCorpus = async (): Promise<readonly LabelledPage[]> => Promise.all(CORPUS_PAGES.map(loadCorpusPage))
