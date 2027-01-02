import {EFFECT_SLOT, FILL_SLOT, GRID_SLOT, STROKE_SLOT, TEXT_SLOT} from '../model/naming.js'
import {type Instead, keepUnread, type Tree, type Unread, type UnreadFact} from '../model/tree.js'
import {readTextCase, type TextAlign, type TextRun, type Typography} from '../model/typography.js'
import {CHANNEL_MAX, type Color, type FomPaint, type FomPaintStop, type GradientGeometry} from '../model/paint.js'
import {
  type Box,
  type Corner,
  type Corners,
  drawnCorners,
  type Insets,
  readCornersBy,
  statesACorner,
} from '../model/geometry.js'
import {
  boundAliases,
  type FigmaBounds,
  type FigmaColor,
  type FigmaEffect,
  type FigmaNode,
  type FigmaNodesDocument,
  type FigmaPaint,
  type FigmaStyle,
  NO_VARIABLE_NAMES,
  type VariableNames,
} from './figma-schema.js'
import {
  type AutoLayout,
  type FomAnchor,
  type FomBlur,
  type FomConstraints,
  type FomEffect,
  type FomGrowth,
  type FomKind,
  type FomNode,
  type FomShadow,
  type FomSizing,
  type FomStroke,
  type FomStrokeAlign,
  mintFomIdentity,
  readClipping,
  readReflowStatement,
  type StatedFacts,
} from '../model/nodes.js'

const UNREAD = null

const AN_OMITTED_PADDING_IS_THE_ZERO_FIGMA_DEFAULTS_IT_TO = 0
const AN_UNSPECIFIED_SPREAD_IS_THE_ZERO_FIGMA_DEFAULTS_IT_TO = 0
const PERCENT = 100
const DEGREES = 180

const KINDS: Readonly<Record<string, FomKind>> = {
  FRAME: 'frame',
  SECTION: 'frame',
  CANVAS: 'frame',
  DOCUMENT: 'frame',
  COMPONENT: 'component',
  COMPONENT_SET: 'component',
  INSTANCE: 'instance',
  GROUP: 'group',
  BOOLEAN_OPERATION: 'group',
  TEXT: 'text',
  VECTOR: 'vector',
  LINE: 'vector',
  STAR: 'vector',
  POLYGON: 'vector',
  REGULAR_POLYGON: 'vector',
  RECTANGLE: 'vector',
  ELLIPSE: 'vector',
}

const RASTERISABLE: readonly string[] = ['RECTANGLE', 'ELLIPSE', 'VECTOR']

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

const GROWTHS: Readonly<Record<string, FomGrowth>> = {FIXED: 'fixed', HUG: 'hug', FILL: 'fill'}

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

type FomFit = Extract<FomPaint, {readonly layer: 'image'}>['fit']

const FITS: Readonly<Record<string, FomFit>> = {
  FILL: 'cover',
  FIT: 'contain',
  TILE: 'none',
  STRETCH: 'none',
}

const NOTHING = 0

const STROKE_ALIGNS: Readonly<Record<string, FomStrokeAlign>> = {
  INSIDE: 'inside',
  CENTER: 'center',
  OUTSIDE: 'outside',
}

const SHADOW_LAYERS: Readonly<Record<string, FomShadow['layer']>> = {
  DROP_SHADOW: 'drop-shadow',
  INNER_SHADOW: 'inner-shadow',
}

const BLUR_LAYERS: Readonly<Record<string, FomBlur['layer']>> = {
  LAYER_BLUR: 'layer-blur',
  BACKGROUND_BLUR: 'background-blur',
}

const seen = (drawn: {readonly visible?: boolean | undefined}): boolean => drawn.visible !== false

const visibleFills = (node: FigmaNode): readonly FigmaPaint[] => (node.fills ?? []).filter(seen)

const imageFilled = (node: FigmaNode): boolean => {
  const fills = visibleFills(node)
  return fills.some((paint) => paint.type === 'IMAGE') && !fills.some((paint) => paint.type === 'SOLID')
}

const A_REGION_THE_TABLE_LEAVES_NULL_PAINTS_WHAT_THE_NODE_DOES = null

const NO_PAINT_THE_WHOLE_NODE_STATES: readonly FomPaint[] = []

const paintsItsRegionsApart = (node: FigmaNode): boolean =>
  Object.values(node.fillOverrideTable ?? {}).some(
    (region) => region !== A_REGION_THE_TABLE_LEAVES_NULL_PAINTS_WHAT_THE_NODE_DOES,
  )

const A_RUN_THE_TABLE_LEAVES_UNPAINTED_TAKES_THE_PAINT_THE_NODE_STATES = 0

const paintsItsRunsApart = (node: FigmaNode): boolean =>
  (node.characterStyleOverrides ?? []).some(
    (id) =>
      (node.styleOverrideTable?.[String(id)]?.fills ?? []).length >
      A_RUN_THE_TABLE_LEAVES_UNPAINTED_TAKES_THE_PAINT_THE_NODE_STATES,
  )

type PaintedApart = {readonly perRegion: string[]; readonly perRun: string[]}

const readFills = (node: FigmaNode, bindings: NodeBindings, apart: PaintedApart): readonly FomPaint[] => {
  if (paintsItsRegionsApart(node)) {
    apart.perRegion.push(node.id)
    return NO_PAINT_THE_WHOLE_NODE_STATES
  }
  if (paintsItsRunsApart(node)) {
    apart.perRun.push(node.id)
    return NO_PAINT_THE_WHOLE_NODE_STATES
  }
  const bound = boundTo(bindings, 'fills')
  return visibleFills(node).flatMap((paint) => readPaint(paint, bound))
}

const readKind = (node: FigmaNode): FomKind =>
  imageFilled(node) && RASTERISABLE.includes(node.type) ? 'image' : (KINDS[node.type] ?? 'group')

const readColor = (color: FigmaColor, opacity: number | undefined, bound: string | null): Color => ({
  r: Math.round(color.r * CHANNEL_MAX),
  g: Math.round(color.g * CHANNEL_MAX),
  b: Math.round(color.b * CHANNEL_MAX),
  a: opacity ?? color.a ?? 1,
  token: bound,
})

const UNBOUND = null

type NodeBindings = {
  readonly named: Readonly<Record<string, string>>
  readonly unnamed: readonly string[]
}

const readNodeBindings = (node: FigmaNode, names: VariableNames): NodeBindings => {
  const named: Record<string, string> = {}
  const unnamed: string[] = []
  for (const [property, bound] of Object.entries(node.boundVariables ?? {})) {
    const [alias] = boundAliases(bound)
    if (alias === undefined) continue
    const spelled = alias.name ?? names[alias.id] ?? UNBOUND
    if (spelled === UNBOUND) unnamed.push(alias.id)
    else named[property] = spelled
  }
  return {named, unnamed}
}

const boundTo = (bindings: NodeBindings, property: string): string | null => bindings.named[property] ?? UNBOUND

const CENTERED_GRADIENTS: Readonly<Record<string, Exclude<GradientGeometry['kind'], 'linear'>>> = {
  GRADIENT_RADIAL: 'radial',
  GRADIENT_ANGULAR: 'angular',
  GRADIENT_DIAMOND: 'diamond',
}

const readGradient = (paint: FigmaPaint): GradientGeometry | null => {
  const [start, end, width] = paint.gradientHandlePositions ?? []
  const radius = (handle: typeof end) =>
    start === undefined || handle === undefined ? UNREAD : {x: handle.x - start.x, y: handle.y - start.y}
  const axis = radius(end)
  if (paint.type === 'GRADIENT_LINEAR')
    return {kind: 'linear', angle: axis === null ? UNREAD : (Math.atan2(axis.y, axis.x) * DEGREES) / Math.PI}
  const kind = CENTERED_GRADIENTS[paint.type]
  return typeof kind === 'string' ? {kind, center: start ?? UNREAD, radiusX: axis, radiusY: radius(width)} : null
}

const readStops = (paint: FigmaPaint): readonly FomPaintStop[] =>
  (paint.gradientStops ?? []).map((stop) => ({
    color: readColor(stop.color, undefined, UNBOUND),
    at: Math.round(stop.position * PERCENT),
  }))

const readPaint = (paint: FigmaPaint, bound: string | null): readonly FomPaint[] => {
  if (paint.type === 'SOLID')
    return paint.color === undefined ? [] : [{layer: 'solid', color: readColor(paint.color, paint.opacity, bound)}]
  if (paint.type === 'IMAGE')
    return paint.imageRef === undefined
      ? []
      : [
          {
            layer: 'image',
            source: paint.imageRef,
            fit: FITS[paint.scaleMode ?? ''] ?? 'cover',
            repeat: paint.scaleMode === 'TILE',
          },
        ]
  if (paint.gradientStops === undefined) return []
  const geometry = readGradient(paint)
  return geometry === null ? [] : [{layer: 'gradient', ...geometry, stops: readStops(paint)}]
}

const readStrokeSides = (node: FigmaNode): Insets | null => {
  const held = node.individualStrokeWeights
  if (held === undefined) return null
  return {
    top: held.top ?? NOTHING,
    right: held.right ?? NOTHING,
    bottom: held.bottom ?? NOTHING,
    left: held.left ?? NOTHING,
  }
}

const drawsAnywhere = (weight: number, sides: Insets | null): boolean =>
  weight > NOTHING || (sides !== null && Object.values(sides).some((side) => side > NOTHING))

const readStroke = (node: FigmaNode, bindings: NodeBindings): FomStroke | null => {
  const bound = boundTo(bindings, 'strokes')
  const paints = (node.strokes ?? []).filter(seen).flatMap((paint) => readPaint(paint, bound))
  if (paints.length === NOTHING) return null
  const sides = readStrokeSides(node)
  const weight = node.strokeWeight ?? NOTHING
  if (!drawsAnywhere(weight, sides)) return null
  return {align: STROKE_ALIGNS[node.strokeAlign ?? ''] ?? 'inside', weight, sides, paints}
}

const readEffect = (effect: FigmaEffect): readonly FomEffect[] => {
  const shadow = SHADOW_LAYERS[effect.type]
  if (shadow !== undefined) {
    if (effect.color === undefined) return []
    return [
      {
        layer: shadow,
        x: effect.offset?.x ?? NOTHING,
        y: effect.offset?.y ?? NOTHING,
        blur: effect.radius ?? NOTHING,
        spread: effect.spread ?? AN_UNSPECIFIED_SPREAD_IS_THE_ZERO_FIGMA_DEFAULTS_IT_TO,
        color: readColor(effect.color, undefined, UNBOUND),
      },
    ]
  }
  const blur = BLUR_LAYERS[effect.type]
  return blur === undefined ? [] : [{layer: blur, radius: effect.radius ?? NOTHING}]
}

const readEffects = (node: FigmaNode): readonly FomEffect[] => (node.effects ?? []).filter(seen).flatMap(readEffect)

const HORIZONTAL_TEXT_ALIGNS: Readonly<Record<string, TextAlign['horizontal']>> = {
  LEFT: 'left',
  RIGHT: 'right',
  CENTER: 'center',
  JUSTIFIED: 'justified',
}

const VERTICAL_TEXT_ALIGNS: Readonly<Record<string, TextAlign['vertical']>> = {
  TOP: 'top',
  CENTER: 'center',
  BOTTOM: 'bottom',
}

const readTextAlign = (style: FigmaStyle): TextAlign | null => {
  const horizontal = HORIZONTAL_TEXT_ALIGNS[style.textAlignHorizontal ?? ''] ?? UNREAD
  const vertical = VERTICAL_TEXT_ALIGNS[style.textAlignVertical ?? ''] ?? UNREAD
  return horizontal === null && vertical === null ? null : {horizontal, vertical}
}

const readTypography = (style: FigmaStyle): Typography => ({
  family: style.fontFamily ?? UNREAD,
  style: style.fontStyle ?? UNREAD,
  postScript: style.fontPostScriptName ?? UNREAD,
  weight: style.fontWeight ?? UNREAD,
  size: style.fontSize ?? UNREAD,
  lineHeight: style.lineHeightPx ?? UNREAD,
  letterSpacing: style.letterSpacing ?? UNREAD,
  italic: style.italic ?? UNREAD,
  capHeight: UNREAD,
  baseline: UNREAD,
})

const readTextRun = (content: string, style: FigmaStyle): TextRun => ({
  content,
  case: readTextCase(style.textCase),
  align: readTextAlign(style),
  typography: readTypography(style),
})

const readText = (node: FigmaNode): FomNode['text'] => {
  const style = node.style
  if (node.type !== 'TEXT' || style === undefined) return null
  const content = node.characters ?? ''
  const text = readTextRun(content, style)
  const overrides = node.characterStyleOverrides
  if (!overrides?.some((id) => id !== 0)) return text
  const idAt = (index: number) => overrides[index] ?? 0
  const runStyle = (id: number): FigmaStyle => {
    if (id === 0) return style
    const override = node.styleOverrideTable?.[id]
    return override === undefined ? {} : {...style, ...override}
  }
  const runs: TextRun[] = []
  let start = 0
  while (start < content.length) {
    const id = idAt(start)
    let end = start + 1
    while (end < content.length && idAt(end) === id) end += 1
    runs.push(readTextRun(content.slice(start, end), runStyle(id)))
    start = end
  }
  return {...text, runs}
}

const CORNER_AT: Readonly<Record<Corner, number>> = {'top-left': 0, 'top-right': 1, 'bottom-right': 2, 'bottom-left': 3}

const readCorners = (node: FigmaNode): Corners | null => {
  const each = node.rectangleCornerRadii
  if (each !== undefined) {
    const stated = readCornersBy((corner) => each[CORNER_AT[corner]] ?? null)
    if (statesACorner(stated)) return stated
  }
  const every = node.cornerRadius
  return every === undefined ? null : readCornersBy(() => every)
}

const readPadding = (node: FigmaNode): Insets => ({
  top: node.paddingTop ?? AN_OMITTED_PADDING_IS_THE_ZERO_FIGMA_DEFAULTS_IT_TO,
  right: node.paddingRight ?? AN_OMITTED_PADDING_IS_THE_ZERO_FIGMA_DEFAULTS_IT_TO,
  bottom: node.paddingBottom ?? AN_OMITTED_PADDING_IS_THE_ZERO_FIGMA_DEFAULTS_IT_TO,
  left: node.paddingLeft ?? AN_OMITTED_PADDING_IS_THE_ZERO_FIGMA_DEFAULTS_IT_TO,
})

const THE_SPACING_SPACE_BETWEEN_LEAVES_OVER_IS_NO_SPACING_THE_DESIGN_STATES = null

const readGap = (node: FigmaNode, justify: AutoLayout['justify']): number | null =>
  justify === 'between'
    ? THE_SPACING_SPACE_BETWEEN_LEAVES_OVER_IS_NO_SPACING_THE_DESIGN_STATES
    : (node.itemSpacing ?? null)

const readAutoLayout = (node: FigmaNode): AutoLayout | null => {
  const axis = AXES[node.layoutMode ?? '']
  if (axis === undefined) return null
  const justify = JUSTIFIES[node.primaryAxisAlignItems ?? ''] ?? 'start'
  return {
    axis,
    gap: readGap(node, justify),
    padding: readPadding(node),
    align: ALIGNS[node.counterAxisAlignItems ?? ''] ?? 'start',
    justify,
    wrap: node.layoutWrap === 'WRAP',
    grow: (node.layoutGrow ?? 0) > 0,
  }
}

const readSizing = (node: FigmaNode): FomSizing | null => {
  const h = GROWTHS[node.layoutSizingHorizontal ?? ''] ?? null
  const v = GROWTHS[node.layoutSizingVertical ?? ''] ?? null
  return h === null && v === null ? null : {h, v}
}

const readConstraints = (node: FigmaNode): FomConstraints | null => {
  const horizontal = ANCHORS[node.constraints?.horizontal ?? ''] ?? UNREAD
  const vertical = ANCHORS[node.constraints?.vertical ?? ''] ?? UNREAD
  return horizontal === null && vertical === null ? null : {horizontal, vertical}
}

const readVariants = (node: FigmaNode): Readonly<Record<string, string>> =>
  Object.fromEntries(
    Object.entries(node.componentProperties ?? {}).map(([name, property]) => [name, String(property.value)]),
  )

const SLOT_OF: Readonly<Record<string, string>> = {
  fill: FILL_SLOT,
  fills: FILL_SLOT,
  stroke: STROKE_SLOT,
  strokes: STROKE_SLOT,
  effect: EFFECT_SLOT,
  effects: EFFECT_SLOT,
  text: TEXT_SLOT,
  grid: GRID_SLOT,
}

const readStyleNames = (node: FigmaNode, spelled: StyleNames): Readonly<Record<string, string>> | undefined => {
  const named = Object.fromEntries(
    Object.entries(node.styles ?? {}).flatMap(([slot, held]) => {
      const kind = SLOT_OF[slot]
      const name = spelled[held] ?? held
      return kind === undefined || name === '' ? [] : [[kind, name] as const]
    }),
  )
  return Object.keys(named).length === NOTHING ? undefined : named
}

const boxIn = (bounds: FigmaBounds, origin: FigmaBounds): Box => ({
  x: bounds.x - origin.x,
  y: bounds.y - origin.y,
  w: bounds.width,
  h: bounds.height,
})

const statedStyles = (
  named: Readonly<Record<string, string>> | undefined,
): {readonly styles?: Readonly<Record<string, string>>} => (named === undefined ? {} : {styles: named})

type Unnamed = {nodes: string[]; variables: string[]; spelled: number}

type Growing = {
  readonly origin: FigmaBounds
  readonly spelled: StyleNames
  readonly names: VariableNames
  readonly byKey: Record<string, FomNode>
  readonly unnamed: Unnamed
  readonly apart: PaintedApart
}

const A_NODE_THAT_PAINTS_NOTHING_STATES_NO_INK_BOX = null

const inkIn = (node: FigmaNode, origin: FigmaBounds): Box | null => {
  const ink = node.absoluteRenderBounds
  return ink === undefined || ink === null ? A_NODE_THAT_PAINTS_NOTHING_STATES_NO_INK_BOX : boxIn(ink, origin)
}

const fomNodes = (node: FigmaNode, growing: Growing): readonly FomNode[] => {
  if (!seen(node)) return []
  const bounds = node.absoluteBoundingBox
  if (bounds === undefined || bounds === null) return fomChildren(node, growing)
  const bindings = readNodeBindings(node, growing.names)
  growing.unnamed.spelled += Object.keys(bindings.named).length
  if (bindings.unnamed.length > NOTHING) {
    growing.unnamed.nodes.push(node.id)
    growing.unnamed.variables.push(...bindings.unnamed)
  }
  const box = boxIn(bounds, growing.origin)
  const kind = readKind(node)
  const stated: StatedFacts = {
    name: node.name,
    kind,
    clips: readClipping(kind, node.clipsContent),
    radius: drawnCorners(readCorners(node), box),
    text: readText(node),
    fills: readFills(node, bindings, growing.apart),
    stroke: readStroke(node, bindings),
    effects: readEffects(node),
    opacity: node.opacity ?? null,
    autoLayout: readAutoLayout(node),
    reflow: readReflowStatement(node.reflow),
    sizing: readSizing(node),
    constraints: readConstraints(node),
    variables: bindings.named,
    variants: readVariants(node),
  }
  const built: FomNode = {
    key: node.id,
    fingerprint: mintFomIdentity(stated),
    ...stated,
    ...statedStyles(readStyleNames(node, growing.spelled)),
    box,
    ink: inkIn(node, growing.origin),
    children: fomChildren(node, growing),
  }
  growing.byKey[built.key] = built
  return [built]
}

const fomChildren = (node: FigmaNode, growing: Growing): readonly FomNode[] =>
  (node.children ?? []).flatMap((child) => fomNodes(child, growing))

const bounded = (node: FigmaNode): FigmaNode | null => {
  if (!seen(node)) return null
  if (node.absoluteBoundingBox !== undefined && node.absoluteBoundingBox !== null) return node
  for (const child of node.children ?? []) {
    const found = bounded(child)
    if (found !== null) return found
  }
  return null
}

const NAMES_NO_NODE = ''

type Entry = NonNullable<FigmaNodesDocument['nodes'][string]>

const pickEntry = (document: FigmaNodesDocument, node: string): Entry | null => {
  const entries = Object.entries(document.nodes).flatMap(([id, entry]) => (entry === null ? [] : [{id, entry}]))
  const chosen = node === NAMES_NO_NODE ? entries[0] : entries.find((entry) => entry.id === node)
  return chosen === undefined ? null : chosen.entry
}

const A_PAGE_IS_NOT_A_FRAME: readonly string[] = ['CANVAS', 'DOCUMENT']

export const pickPage = (document: FigmaNodesDocument, node: string): FigmaNode | null => {
  const named = pickEntry(document, node)?.document ?? null
  return named === null || !A_PAGE_IS_NOT_A_FRAME.includes(named.type) ? null : named
}

export const pickFrame = (document: FigmaNodesDocument, node: string): FigmaNode | null => {
  const chosen = pickEntry(document, node)
  return chosen === null ? null : bounded(chosen.document)
}

export type StyleNames = Readonly<Record<string, string>>

const NAMES_NO_STYLE: StyleNames = {}

export const pickStyleNames = (document: FigmaNodesDocument, node: string): StyleNames => {
  const chosen = pickEntry(document, node)
  if (chosen === null) return NAMES_NO_STYLE
  return Object.fromEntries(Object.entries(chosen.styles ?? {}).map(([id, held]) => [id, held.name] as const))
}

export type BoundNames = {
  readonly names: VariableNames
  readonly designSource: string
  readonly call: string
  readonly refused: string | null
  readonly instead?: Instead
}

const NO_DESIGN_SOURCE_ASKED = null

const UNNAMED_FACTS: readonly UnreadFact[] = ['tokens']

const AN_ID_IS_NOT_A_NAME =
  'The node identifies the bound property and variable ID. Without the variable name, no rung of the naming ladder can match it to a project token.'

const sayInstead = (instead: Instead | undefined): string =>
  instead === undefined
    ? ''
    : ` If Figma denied access, that denial is not a defect of the instrument. To close the gap, run every call in instead.calls on your Figma MCP for the listed file and node, then pass the answers verbatim in ${instead.pass} to a tool in instead.tools.`

const unnamedBindings = (bound: BoundNames, unnamed: Unnamed): readonly Unread[] => {
  if (unnamed.nodes.length === NOTHING) return []
  const variables = new Set(unnamed.variables).size
  const unspelled = unnamed.variables.length
  const nodes = unnamed.nodes.length
  const bindings = unnamed.spelled + unspelled
  const said = {
    facts: [...UNNAMED_FACTS],
    designSource: bound.designSource,
    call: bound.call,
    ...(bound.instead === undefined ? {} : {instead: bound.instead}),
  }
  if (bound.refused !== null)
    return [
      {
        ...said,
        how: 'uncarried',
        reason: `This read left ${String(variables)} variables unnamed across ${String(nodes)} binding nodes because ${bound.refused}.${sayInstead(bound.instead)} ${AN_ID_IS_NOT_A_NAME}`,
      },
    ]
  return [
    {
      ...said,
      how: 'unspoken',
      nodes: [...unnamed.nodes],
      reason: `${AN_ID_IS_NOT_A_NAME} The variables table covers only this file’s own definitions, so it spelled ${String(unnamed.spelled)} of the ${String(bindings)} bindings this design states and left ${String(unspelled)} on ${String(nodes)} nodes unnamed.`,
    },
  ]
}

const PAINT_FACTS: readonly UnreadFact[] = ['fills']

const A_PAINT_STATED_PER_REGION = 'a geometry node whose fillOverrideTable paints its regions apart'

const A_PAINT_STATED_PER_RUN = 'a text node whose styleOverrideTable paints its runs apart'

const PER_REGION_PAINT =
  'Each of these nodes states a fillOverrideTable, which paints the regions that table names with paints of their own and leaves every other region the paint the node itself states, so the design states no one paint for the whole node. This reader states one paint stack per node, so it states none of them here rather than the node’s own paint, which is the paint of only the regions the table does not name, and which on a node whose other regions are the ones that show is a colour nothing of it is painted with. design_query with from: "drawn" obtains the asset Figma renders the node from, and every region carries its own paint in that SVG.'

const PER_RUN_PAINT =
  'Each of these text nodes states a styleOverrideTable whose entries paint the characters they cover with paints of their own, and leaves every character no entry covers the paint the node itself states, so the design states no one paint for the whole node. This reader states one paint stack per node, so it states none of them here rather than the node’s own paint, which on a node every character of which an entry covers is a colour no glyph of it is drawn in. design_query with from: "stated" states each run of the node, and the page draws one element per run.'

const perRegionPaint = (bound: BoundNames, perRegion: readonly string[]): readonly Unread[] =>
  perRegion.length === NOTHING
    ? []
    : [
        {
          facts: [...PAINT_FACTS],
          how: 'unshaped',
          shape: A_PAINT_STATED_PER_REGION,
          designSource: bound.designSource,
          call: bound.call,
          nodes: [...perRegion],
          reason: PER_REGION_PAINT,
        },
      ]

const perRunPaint = (bound: BoundNames, perRun: readonly string[]): readonly Unread[] =>
  perRun.length === NOTHING
    ? []
    : [
        {
          facts: [...PAINT_FACTS],
          how: 'unshaped',
          shape: A_PAINT_STATED_PER_RUN,
          designSource: bound.designSource,
          call: bound.call,
          nodes: [...perRun],
          reason: PER_RUN_PAINT,
        },
      ]

export const readFomTree = (
  frame: FigmaNode,
  spelled: StyleNames = NAMES_NO_STYLE,
  bound: BoundNames | null = NO_DESIGN_SOURCE_ASKED,
): Tree<FomNode> => {
  const origin = frame.absoluteBoundingBox ?? {x: 0, y: 0, width: 0, height: 0}
  const byKey: Record<string, FomNode> = {}
  const unnamed: Unnamed = {nodes: [], variables: [], spelled: NOTHING}
  const apart: PaintedApart = {perRegion: [], perRun: []}
  const names = bound === null ? NO_VARIABLE_NAMES : bound.names
  const [root] = fomNodes(frame, {origin, spelled, names, byKey, unnamed, apart})
  if (root === undefined) throw new Error('the Figma frame has no visible root node')
  const tree: Tree<FomNode> = {root, byKey}
  if (bound === null) return tree
  return keepUnread(tree, [
    ...perRegionPaint(bound, apart.perRegion),
    ...perRunPaint(bound, apart.perRun),
    ...unnamedBindings(bound, unnamed),
  ])
}

type Missing = {readonly facts: ReadonlySet<UnreadFact>; readonly nodes: ReadonlySet<string> | null}

const cameUpShortAt = (missing: Missing, key: string): boolean => missing.nodes === null || missing.nodes.has(key)

const filledNode = (
  live: FomNode,
  stored: Readonly<Record<string, FomNode>>,
  missing: Missing,
  byKey: Record<string, FomNode>,
): FomNode => {
  const children = live.children.map((child) => filledNode(child, stored, missing, byKey))
  const held = stored[live.key]
  const short = cameUpShortAt(missing, live.key)
  const read = (fact: UnreadFact): FomNode => (held !== undefined && short && missing.facts.has(fact) ? held : live)
  const said = read('text')
  const painted = read('fills')
  const laid = read('autoLayout')
  const stated: StatedFacts = {
    name: live.name,
    kind: live.kind,
    clips: live.clips,
    radius: live.radius,
    text: said.text,
    fills: painted.fills,
    stroke: painted.stroke,
    effects: painted.effects,
    opacity: painted.opacity,
    autoLayout: laid.autoLayout,
    reflow: live.reflow,
    sizing: live.sizing,
    constraints: live.constraints,
    variables: live.variables,
    variants: live.variants,
  }
  const built: FomNode = {
    key: live.key,
    fingerprint: mintFomIdentity(stated),
    ...stated,
    ...statedStyles(live.styles),
    box: live.box,
    ink: live.ink,
    children,
  }
  byKey[built.key] = built
  return built
}

export const FACTS_THE_STORE_SUPPLIES: readonly UnreadFact[] = ['text', 'fills', 'autoLayout']

export const readFilledTree = (input: {
  readonly live: Tree<FomNode>
  readonly stored: Tree<FomNode>
  readonly facts: readonly UnreadFact[]
  readonly nodes?: readonly string[]
}): Tree<FomNode> => {
  const byKey: Record<string, FomNode> = {}
  const missing: Missing = {
    facts: new Set(input.facts),
    nodes: input.nodes === undefined ? null : new Set(input.nodes),
  }
  const root = filledNode(input.live.root, input.stored.byKey, missing, byKey)
  return {root, byKey}
}
