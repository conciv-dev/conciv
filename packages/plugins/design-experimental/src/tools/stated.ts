import {z} from 'zod'
import type {Tree} from '../model/tree.js'
import type {DesignRung} from '../model/rung.js'
import {namedByTheDesign} from '../model/naming.js'
import type {Resolver} from '../services/resolver.js'
import {readStatedTypeface} from '../hints/typeface.js'
import type {Dialect, Resolved} from '../model/dialect.js'
import {nearestColourToken} from '../resolve/ladder-resolver.js'
import {NearColourSchema, RefusedSchema} from '../hints/refused.js'
import {readTypeMetrics, type TextRun} from '../model/typography.js'
import type {Corner, Corners, Insets, Padding} from '../model/geometry.js'
import {fitUnit, readStatedSpacings, type Unit} from '../resolve/unit-fit.js'
import type {AutoLayout, FomEffect, FomKind, FomNode, FomStroke} from '../model/nodes.js'
import {type Color, type Components, type FomPaint, readComponents, writtenColor} from '../model/paint.js'

const NamedSchema = z.discriminatedUnion('names', [
  z.strictObject({
    names: z.literal('token'),
    token: z.string().min(1),
    authored: z.string().min(1),
    binds: z.string().min(1).nullable(),
  }),
  z.strictObject({
    names: z.literal('utility'),
    className: z.string().min(1),
    deltaE: z.number().nonnegative().optional(),
  }),
  z.strictObject({names: z.literal('unit'), multiple: z.number(), declaration: z.string().min(1)}),
  z.strictObject({names: z.literal('fitted'), base: z.number(), counts: z.number()}),
  z.strictObject({names: z.literal('intrinsic'), value: z.string().min(1)}),
  z.strictObject({names: z.literal('unnamed'), refused: RefusedSchema}),
])

type Named = z.infer<typeof NamedSchema>

const PaintedSchema = z.strictObject({
  color: z.string().min(1),
  alpha: z.number(),
  variable: z.string().min(1).nullable(),
  named: NamedSchema,
  nearest: NearColourSchema.nullable(),
})

const GradientPointSchema = z.strictObject({x: z.number(), y: z.number()}).nullable()

const GradientSchema = z.strictObject({
  layer: z.literal('gradient'),
  stops: z.array(PaintedSchema.extend({at: z.number()})),
})

const StatedPaintSchema = z.discriminatedUnion('layer', [
  PaintedSchema.extend({layer: z.literal('solid')}),
  z.discriminatedUnion('kind', [
    GradientSchema.extend({kind: z.literal('linear'), angle: z.number().nullable()}),
    GradientSchema.extend({
      kind: z.enum(['radial', 'angular', 'diamond']),
      center: GradientPointSchema,
      radiusX: GradientPointSchema,
      radiusY: GradientPointSchema,
    }),
  ]),
  z.strictObject({
    layer: z.literal('image'),
    source: z.string().min(1),
    fit: z.enum(['cover', 'contain', 'none']),
    repeat: z.boolean(),
  }),
])

const MeasuredSchema = z.strictObject({px: z.number(), named: NamedSchema})

const SidesSchema = z.strictObject({
  top: MeasuredSchema.nullable(),
  right: MeasuredSchema.nullable(),
  bottom: MeasuredSchema.nullable(),
  left: MeasuredSchema.nullable(),
})

const DRAWN_EDGES = {
  inside: 'inset-ring',
  center: 'ring-and-inset-ring-of-half-the-weight',
  outside: 'ring',
  vector: 'stroke-width',
} as const

const StatedStrokeSchema = z.strictObject({
  drawnBy: z.enum(DRAWN_EDGES),
  align: z.enum(['inside', 'center', 'outside']),
  weight: MeasuredSchema,
  sides: z.strictObject({top: z.number(), right: z.number(), bottom: z.number(), left: z.number()}).nullable(),
  paints: z.array(StatedPaintSchema),
})

const StatedEffectSchema = z.discriminatedUnion('layer', [
  z.strictObject({
    layer: z.enum(['drop-shadow', 'inner-shadow']),
    x: z.number(),
    y: z.number(),
    blur: z.number(),
    spread: z.number().nullable(),
    color: z.string().min(1),
    alpha: z.number(),
  }),
  z.strictObject({layer: z.enum(['layer-blur', 'background-blur']), radius: z.number()}),
])

const StatedRunSchema = z.strictObject({
  content: z.string().nullable(),
  case: z.enum(['original', 'upper', 'lower', 'title', 'small-caps']),
  family: z.string().min(1).nullable(),
  style: z.string().min(1).nullable(),
  postScript: z.string().min(1).nullable(),
  weight: z.number().nullable(),
  size: MeasuredSchema.nullable(),
  lineHeight: MeasuredSchema.nullable(),
  letterSpacing: MeasuredSchema.nullable(),
  italic: z.boolean().nullable(),
  align: z
    .strictObject({
      horizontal: z.enum(['left', 'right', 'center', 'justified']).nullable(),
      vertical: z.enum(['top', 'center', 'bottom']).nullable(),
    })
    .nullable(),
})

const StatedTextSchema = StatedRunSchema.extend({
  defaults: StatedRunSchema.pick({size: true, lineHeight: true}).optional(),
  mixed: z.array(z.enum(['size', 'lineHeight'])).optional(),
  runs: z.array(StatedRunSchema).optional(),
})

const StatedLayoutSchema = z.strictObject({
  axis: z.enum(['row', 'column']),
  gap: MeasuredSchema.nullable(),
  padding: SidesSchema.nullable(),
  align: z.enum(['start', 'center', 'end', 'baseline', 'stretch']),
  justify: z.enum(['start', 'center', 'end', 'between', 'around']),
  wrap: z.boolean(),
  grow: z.boolean(),
})

const GrowthSchema = z.enum(['fixed', 'hug', 'fill']).nullable()

const AnchorSchema = z.enum(['min', 'max', 'center', 'scale', 'stretch']).nullable()

export const StatedRowSchema = z.strictObject({
  source: z.enum(['design']),
  key: z.string().min(1),
  parentKey: z.string().min(1).nullable(),
  name: z.string(),
  kind: z.enum(['frame', 'group', 'text', 'vector', 'image', 'instance', 'component']),
  boxX: z.number(),
  boxY: z.number(),
  boxW: z.number(),
  boxH: z.number(),
  fills: z.array(StatedPaintSchema),
  stroke: StatedStrokeSchema.nullable(),
  radius: z
    .strictObject({
      'top-left': MeasuredSchema.nullable(),
      'top-right': MeasuredSchema.nullable(),
      'bottom-right': MeasuredSchema.nullable(),
      'bottom-left': MeasuredSchema.nullable(),
    })
    .nullable(),
  effects: z.array(StatedEffectSchema),
  opacity: z.number().nullable(),
  clips: z.boolean().nullable(),
  text: StatedTextSchema.nullable(),
  layout: StatedLayoutSchema.nullable(),
  reflow: z.strictObject({kind: z.enum(['stack', 'wrap', 'scroll']), minChildWidth: z.number().nullable()}).nullable(),
  sizing: z.strictObject({h: GrowthSchema, v: GrowthSchema}).nullable(),
  constraints: z.strictObject({horizontal: AnchorSchema, vertical: AnchorSchema}).nullable(),
  variables: z.record(z.string(), z.string()),
  variants: z.record(z.string(), z.string()),
  styles: z.record(z.string(), z.string()),
  depth: z.number().int().nonnegative(),
  seq: z.number().int().nonnegative(),
})

export type StatedRow = z.infer<typeof StatedRowSchema>

const READ_FROM_THE_DESIGN = 'design' as const

const NOTHING_BOUND = null

const BOUND_BY_A_VARIABLE: DesignRung = 'variable'

const NOTHING_NEAR = null

const UNNAMED = 'unnamed'

const NO_STYLES: Readonly<Record<string, string>> = {}

const BACKGROUND_COLOR = 'background-color'

const TEXT_COLOR = 'color'

const BORDER_COLOR = 'border-color'

const BORDER_WIDTH = 'border-width'

const DRAWS_ITS_EDGE_AS_A_VECTOR: FomKind = 'vector'

const BORDER_RADIUS = 'border-radius'

const FONT_SIZE = 'font-size'

const LINE_HEIGHT = 'line-height'

const LETTER_SPACING = 'letter-spacing'

const GAP = 'gap'

const PADDING_OF = {
  top: 'padding-top',
  right: 'padding-right',
  bottom: 'padding-bottom',
  left: 'padding-left',
} as const

export type Spoken = {readonly dialect: Dialect; readonly resolver: Resolver}

type Naming = Spoken & {readonly unit: Unit | null}

const sayIntrinsic = (value: unknown): string => (typeof value === 'string' ? value : JSON.stringify(value))

const namedUtility = (resolved: Extract<Resolved, {tier: 'utility'}>): Named => ({
  names: 'utility',
  className: resolved.className,
  ...('color' in resolved ? {deltaE: resolved.deltaE} : {}),
})

const namedBy = (resolved: Resolved): Named => {
  if (resolved.tier === 'token')
    return {
      names: 'token',
      token: resolved.token,
      authored: resolved.authored,
      binds: resolved.binds?.rung === BOUND_BY_A_VARIABLE ? resolved.binds.name : NOTHING_BOUND,
    }
  if (resolved.tier === 'bound') return {names: 'unnamed', refused: resolved.refused}
  if (resolved.tier === 'utility') return namedUtility(resolved)
  if (resolved.tier === 'unit')
    return {
      names: 'unit',
      multiple: resolved.multiple,
      declaration: `${resolved.declaration.name}: ${resolved.declaration.value}`,
    }
  if (resolved.tier === 'fitted') return {names: 'fitted', base: resolved.fittedBase, counts: resolved.counts}
  if (resolved.tier === 'intrinsic') return {names: 'intrinsic', value: sayIntrinsic(resolved.value)}
  return {names: 'unnamed', refused: resolved.refused}
}

const namesLength = (input: {
  readonly naming: Naming
  readonly node: FomNode
  readonly property: string
  readonly px: number
}): Named =>
  namedBy(
    input.naming.resolver.resolve({
      value: {property: input.property, px: input.px},
      dialect: input.naming.dialect,
      unit: input.naming.unit,
      element: null,
      named: namedByTheDesign(input.node, input.property),
      box: input.node.box,
    }),
  )

const measured = (input: {
  readonly naming: Naming
  readonly node: FomNode
  readonly property: string
  readonly px: number | null
}): z.infer<typeof MeasuredSchema> | null =>
  input.px === null
    ? null
    : {
        px: input.px,
        named: namesLength({naming: input.naming, node: input.node, property: input.property, px: input.px}),
      }

const namesColour = (input: {
  readonly naming: Naming
  readonly node: FomNode
  readonly property: string
  readonly color: Components
  readonly variable: string | null
}): Named =>
  namedBy(
    input.naming.resolver.resolve({
      value: {property: input.property, color: input.color, renders: null, variable: input.variable},
      dialect: input.naming.dialect,
      unit: input.naming.unit,
      element: null,
      named: namedByTheDesign(input.node, input.property),
      box: input.node.box,
    }),
  )

const painted = (input: {
  readonly naming: Naming
  readonly node: FomNode
  readonly property: string
  readonly color: Color
}): z.infer<typeof PaintedSchema> => {
  const components = readComponents(input.color)
  const named = namesColour({
    naming: input.naming,
    node: input.node,
    property: input.property,
    color: components,
    variable: input.color.token,
  })
  return {
    color: writtenColor(components),
    alpha: input.color.a,
    variable: input.color.token,
    named,
    nearest:
      named.names === UNNAMED ? nearestColourToken({value: components, dialect: input.naming.dialect}) : NOTHING_NEAR,
  }
}

const statedPaint = (input: {
  readonly naming: Naming
  readonly node: FomNode
  readonly property: string
  readonly paint: FomPaint
}): z.infer<typeof StatedPaintSchema> => {
  const {naming, node, paint, property} = input
  if (paint.layer === 'solid') return {layer: 'solid', ...painted({naming, node, property, color: paint.color})}
  if (paint.layer === 'image') return paint
  return {
    ...paint,
    stops: paint.stops.map((stop) => ({...painted({naming, node, property, color: stop.color}), at: stop.at})),
  }
}

const statedSides = (input: {
  readonly naming: Naming
  readonly node: FomNode
  readonly padding: Padding | null
}): z.infer<typeof SidesSchema> | null => {
  const {naming, node, padding} = input
  if (padding === null) return null
  const side = (at: keyof typeof PADDING_OF) => measured({naming, node, property: PADDING_OF[at], px: padding[at]})
  return {top: side('top'), right: side('right'), bottom: side('bottom'), left: side('left')}
}

const strokeSides = (sides: Insets | null) =>
  sides === null ? null : {top: sides.top, right: sides.right, bottom: sides.bottom, left: sides.left}

const statedStroke = (input: {
  readonly naming: Naming
  readonly node: FomNode
  readonly stroke: FomStroke | null
}): z.infer<typeof StatedStrokeSchema> | null => {
  const {naming, node, stroke} = input
  if (stroke === null) return null
  return {
    drawnBy: node.kind === DRAWS_ITS_EDGE_AS_A_VECTOR ? DRAWN_EDGES.vector : DRAWN_EDGES[stroke.align],
    align: stroke.align,
    weight: {px: stroke.weight, named: namesLength({naming, node, property: BORDER_WIDTH, px: stroke.weight})},
    sides: strokeSides(stroke.sides),
    paints: stroke.paints.map((paint) => statedPaint({naming, node, property: BORDER_COLOR, paint})),
  }
}

const statedRadius = (input: {
  readonly naming: Naming
  readonly node: FomNode
  readonly radius: Corners | null
}): StatedRow['radius'] => {
  const {naming, node, radius} = input
  if (radius === null) return null
  const corner = (at: Corner) => measured({naming, node, property: BORDER_RADIUS, px: radius[at]})
  return {
    'top-left': corner('top-left'),
    'top-right': corner('top-right'),
    'bottom-right': corner('bottom-right'),
    'bottom-left': corner('bottom-left'),
  }
}

const statedEffect = (effect: FomEffect): z.infer<typeof StatedEffectSchema> =>
  'color' in effect
    ? {
        layer: effect.layer,
        x: effect.x,
        y: effect.y,
        blur: effect.blur,
        spread: effect.spread,
        color: writtenColor(readComponents(effect.color)),
        alpha: effect.color.a,
      }
    : effect

const statedRun = (
  text: TextRun,
  input: {readonly naming: Naming; readonly node: FomNode},
): z.infer<typeof StatedRunSchema> => {
  const {naming, node} = input
  const {typography} = text
  const face = readStatedTypeface(typography.family, typography.style)
  return {
    content: text.content,
    case: text.case,
    family: face?.family ?? typography.family,
    style: face?.style ?? typography.style,
    postScript: typography.postScript,
    weight: typography.weight,
    size: measured({naming, node, property: FONT_SIZE, px: typography.size}),
    lineHeight: measured({naming, node, property: LINE_HEIGHT, px: typography.lineHeight}),
    letterSpacing: measured({naming, node, property: LETTER_SPACING, px: typography.letterSpacing}),
    italic: typography.italic,
    align: text.align,
  }
}

const statedText = (node: FomNode, naming: Naming): StatedRow['text'] => {
  const {text} = node
  if (text === null) return null
  const base = statedRun(text, {naming, node})
  if (text.runs === undefined) return base
  const {size, lineHeight, mixed} = readTypeMetrics(text)
  return {
    ...base,
    size: measured({naming, node, property: FONT_SIZE, px: size}),
    lineHeight: measured({naming, node, property: LINE_HEIGHT, px: lineHeight}),
    defaults: {size: base.size, lineHeight: base.lineHeight},
    mixed,
    runs: text.runs.map((run) => statedRun(run, {naming, node})),
  }
}

const statedLayout = (input: {
  readonly naming: Naming
  readonly node: FomNode
  readonly layout: AutoLayout | null
}): z.infer<typeof StatedLayoutSchema> | null => {
  const {layout, naming, node} = input
  if (layout === null) return null
  return {
    axis: layout.axis,
    gap: measured({naming, node, property: GAP, px: layout.gap}),
    padding: statedSides({naming, node, padding: layout.padding}),
    align: layout.align,
    justify: layout.justify,
    wrap: layout.wrap,
    grow: layout.grow,
  }
}

const paintsItsText = (node: FomNode): boolean => node.kind === 'text' || node.text !== null

const FIRST = 0

const NEXT = 1

const ROOT_DEPTH = 0

export const readStatedRows = (input: {
  readonly tree: Tree<FomNode>
  readonly spoken: Spoken
}): readonly StatedRow[] => {
  const naming: Naming = {...input.spoken, unit: fitUnit(readStatedSpacings(input.tree))}
  const keys = new Map(Object.entries(input.tree.byKey).map(([key, node]) => [node, key] as const))
  const rows: StatedRow[] = []
  const walk = (node: FomNode, parentKey: string | null, depth: number) => {
    const key = keys.get(node)
    if (key !== undefined) {
      const property = paintsItsText(node) ? TEXT_COLOR : BACKGROUND_COLOR
      rows.push({
        source: READ_FROM_THE_DESIGN,
        key,
        parentKey,
        name: node.name,
        kind: node.kind,
        boxX: node.box.x,
        boxY: node.box.y,
        boxW: node.box.w,
        boxH: node.box.h,
        fills: node.fills.map((paint) => statedPaint({naming, node, property, paint})),
        stroke: statedStroke({naming, node, stroke: node.stroke}),
        radius: statedRadius({naming, node, radius: node.radius}),
        effects: node.effects.map(statedEffect),
        opacity: node.opacity,
        clips: node.clips,
        text: statedText(node, naming),
        layout: statedLayout({naming, node, layout: node.autoLayout}),
        reflow: node.reflow,
        sizing: node.sizing,
        constraints: node.constraints,
        variables: node.variables,
        variants: node.variants,
        styles: node.styles ?? NO_STYLES,
        depth,
        seq: rows.length + FIRST,
      })
    }
    for (const child of node.children) walk(child, key ?? parentKey, depth + NEXT)
  }
  walk(input.tree.root, null, ROOT_DEPTH)
  return rows
}
