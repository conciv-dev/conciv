import {scoreStated} from './spacing-scorer.js'
import {FONT_SIZE} from '../model/typography.js'
import {
  along,
  castShadow,
  cornerProperty,
  laidOutGap,
  readDeclaredGap,
  readGapSides,
  readPageCorners,
  type GapSides,
} from '../hints/declared-and-measured.js'
import {FIXED_AXES, fixesTheAxis} from '../hints/reach.js'
import {drawsItsEdgeAsAVector, readVectorStroke, STROKE_PAINT, STROKE_WIDTH} from '../hints/stroke.js'
import type {Declaration} from '../model/declaration.js'
import {anchorsItsPair, type Edge} from '../model/edge.js'
import {CORNERS, INSET_SIDES, type Axis, type Box, type InsetSide} from '../model/geometry.js'
import {edgeStanding, type Mapping} from '../model/mapping.js'
import {readDesignFill, readPageFill, readSolidBinding, readSolidComponents} from '../model/fill.js'
import {
  castPlaces,
  type Ancestry,
  type CssomNode,
  type DomNode,
  type FomNode,
  type FomShadow,
  type FomStroke,
  type Measured,
} from '../model/nodes.js'
import type {Ref} from '../model/ref.js'
import {paintProperty, type Components, type Surface} from '../model/paint.js'
import {readWords, TEXT_PROPERTY} from '../model/rendered-text.js'
import type {Agreement, Read, Spacing, Stated, StatedTree} from '../model/stated.js'
import type {Tree} from '../model/tree.js'
import {hasArea} from '../pairing/placement.js'
import {readLengthPx} from '../vocabulary/css-harvest.js'
import {LETTER_SPACING, LINE_HEIGHT, readTypeLength} from '../model/typography.js'

const NONE = 0

const PAIRED: readonly string[] = ['matched', 'tentative']

const UNSTATED: Agreement = 'unstated'

type Parented<N> = {readonly children: readonly N[]}

const readKeys = <N>(tree: Tree<N>): ReadonlyMap<N, string> =>
  new Map(Object.entries(tree.byKey).map(([key, node]): [N, string] => [node, key]))

const DECLARED: Read = 'declared'

const MEASURED: Read = 'measured'

const readParents = <N extends Parented<N>>(tree: Tree<N>): ReadonlyMap<string, N> => {
  const keys = readKeys(tree)
  const held = new Map<string, N>()
  for (const node of Object.values(tree.byKey))
    for (const child of node.children) {
      const key = keys.get(child)
      if (key !== undefined) held.set(key, node)
    }
  return held
}

const paintsARegion = (declaration: Declaration): boolean => {
  const {property} = declaration
  if (property.startsWith('background')) return true
  if (property.startsWith('border')) return !property.includes('radius')
  return property === 'outline' || property === 'box-shadow'
}

const gapSides = (input: {
  readonly node: FomNode
  readonly dom: DomNode
  readonly style: CssomNode | undefined
  readonly axis: Axis
}): GapSides | null => readGapSides({...input, style: input.style ?? null})

type Levels<N> = {readonly node: N; readonly parent: N; readonly axis: Axis; readonly parentAxis: Axis}

type Styles = {readonly node: CssomNode | undefined; readonly parent: CssomNode | undefined}

type Spacings = {readonly design: Spacing; readonly page: Spacing}

const spacingBetween = (input: {
  readonly levels: Levels<FomNode>
  readonly page: {readonly node: DomNode; readonly parent: DomNode}
  readonly styles: Styles
}): Spacings | null => {
  const inside = gapSides({
    node: input.levels.node,
    dom: input.page.node,
    style: input.styles.node,
    axis: input.levels.axis,
  })
  const around = gapSides({
    node: input.levels.parent,
    dom: input.page.parent,
    style: input.styles.parent,
    axis: input.levels.parentAxis,
  })
  if (inside === null || around === null) return null
  return {
    design: {inside: inside.design, around: around.design, contained: input.levels.node.fills.length !== NONE},
    page: {
      inside: inside.page,
      around: around.page,
      contained: input.styles.node?.declarations.some(paintsARegion) ?? false,
    },
  }
}

export type StatedReading = {
  readonly design: Tree<FomNode>
  readonly page: Measured
  readonly mapping: Mapping
}

export const GAP_PROPERTY = 'gap'

export const BOX_SHADOW_PROPERTY = 'box-shadow'

export const padProperty = (side: InsetSide): string => `padding-${side}`

export const borderWidthProperty = (side: InsetSide): string => `border-${side}-width`

const borderColourProperty = (side: InsetSide): string => `border-${side}-color`

export const BORDER_PROPERTIES: readonly string[] = INSET_SIDES.flatMap((side) => [
  borderWidthProperty(side),
  borderColourProperty(side),
])

const EDGE: Surface = 'text-or-edge'

const CAST_NOTHING = 'none'

const UNCAST: readonly number[] = [NONE, NONE, NONE, NONE]

const insetBetween = (input: {
  readonly gaps: GapSides
  readonly node: FomNode
  readonly style: CssomNode | undefined
  readonly side: InsetSide
}): Spacings | null => {
  const around = input.node.autoLayout?.padding?.[input.side]
  const value = input.style?.properties[padProperty(input.side)]
  const px = value === undefined ? null : readLengthPx(value)
  if (around === undefined || around === null || px === null) return null
  return {
    design: {inside: input.gaps.design, around, contained: input.node.fills.length !== NONE},
    page: {inside: input.gaps.page, around: px, contained: input.style?.declarations.some(paintsARegion) ?? false},
  }
}

type Compared = {
  readonly design: Ref
  readonly page: Ref
  readonly node: FomNode
  readonly dom: DomNode
  readonly style: CssomNode | undefined
  readonly axis: Axis
}

const statedType = (input: {
  readonly design: Ref
  readonly page: Ref
  readonly node: FomNode
  readonly style: CssomNode | undefined
}): readonly Stated[] => {
  const typography = input.node.text?.typography
  if (typography === undefined) return []
  const value = input.style?.properties[FONT_SIZE]
  const fontSize = value === undefined ? null : readLengthPx(value)
  const stated: readonly (readonly [string, number | null])[] = [
    [FONT_SIZE, typography.size],
    [LINE_HEIGHT, typography.lineHeight],
    [LETTER_SPACING, typography.letterSpacing],
  ]
  return stated.flatMap(([property, design]): readonly Stated[] => {
    const built = readTypeLength({property, value: input.style?.properties[property], fontSize})
    if (design === null || built === null) return []
    return [
      {
        design: input.design,
        page: input.page,
        channel: 'length',
        property,
        spacing: null,
        inset: null,
        size: {design, page: built, read: DECLARED},
        separation: null,
        paint: null,
        words: null,
        share: null,
      },
    ]
  })
}

const statedRadius = (input: {
  readonly design: Ref
  readonly page: Ref
  readonly node: FomNode
  readonly style: CssomNode | undefined
}): readonly Stated[] => {
  const stated = input.node.radius
  const built = readPageCorners(input.style ?? null)
  if (stated === null || built === null) return []
  return CORNERS.flatMap((corner): readonly Stated[] => {
    const design = stated[corner]
    const page = built[corner]
    if (design === null || page === null) return []
    return [
      {
        design: input.design,
        page: input.page,
        channel: 'length',
        property: cornerProperty(corner),
        spacing: null,
        inset: null,
        size: {design, page, read: DECLARED},
        separation: null,
        paint: null,
        words: null,
        share: null,
      },
    ]
  })
}

export const STATED_GAP = 'stated-gap'

const statedGapLength = (input: {
  readonly design: Ref
  readonly page: Ref
  readonly node: FomNode
  readonly dom: DomNode
  readonly style: CssomNode | undefined
}): readonly Stated[] => {
  const layout = input.node.autoLayout
  if (layout === null || layout.gap === null) return []
  const declared = readDeclaredGap({style: input.style ?? null, axis: layout.axis})
  const page = declared ?? laidOutGap(input.dom, layout.axis)
  if (page === null) return []
  return [
    {
      design: input.design,
      page: input.page,
      channel: 'length',
      property: STATED_GAP,
      spacing: null,
      inset: null,
      size: {design: layout.gap, page, read: declared === null ? MEASURED : DECLARED},
      separation: null,
      paint: null,
      words: null,
      share: null,
    },
  ]
}

const SMALLEST_CHILD_WIDTH = 'smallest-child-width'

const narrowestChild = (dom: DomNode): number | null => {
  const widths = dom.children.filter(hasArea).map((child) => child.box.w)
  return widths.length === NONE ? null : Math.min(...widths)
}

const statedSmallestChild = (input: {
  readonly design: Ref
  readonly page: Ref
  readonly node: FomNode
  readonly dom: DomNode
}): readonly Stated[] => {
  const smallest = input.node.reflow?.minChildWidth ?? null
  const narrowest = narrowestChild(input.dom)
  if (smallest === null || narrowest === null) return []
  return [
    {
      design: input.design,
      page: input.page,
      channel: 'length',
      property: SMALLEST_CHILD_WIDTH,
      spacing: null,
      inset: null,
      size: {design: smallest, page: narrowest, read: MEASURED},
      separation: null,
      paint: null,
      words: null,
      share: null,
    },
  ]
}

const statedFixed = (input: {
  readonly design: Ref
  readonly page: Ref
  readonly node: FomNode
  readonly parent: FomNode | null
  readonly dom: DomNode
}): readonly Stated[] =>
  FIXED_AXES.flatMap((one): readonly Stated[] =>
    fixesTheAxis({node: input.node, parent: input.parent, axis: one})
      ? [
          {
            design: input.design,
            page: input.page,
            channel: 'length',
            property: one.axis,
            spacing: null,
            inset: null,
            size: {design: input.node.box[one.dim], page: input.dom.box[one.dim], read: MEASURED},
            separation: null,
            paint: null,
            words: null,
            share: null,
          },
        ]
      : [],
  )

const AT_LEAST_ONE_PIXEL = 1

const shareOfIts = (input: {readonly node: Box; readonly parent: Box; readonly axis: Axis}): number =>
  along(input.node, input.axis).size / Math.max(along(input.parent, input.axis).size, AT_LEAST_ONE_PIXEL)

const STRETCHED = 'stretch'

const claimsAShareOfIts = (input: {readonly node: FomNode; readonly axis: Axis}): boolean =>
  input.node.sizing?.[input.axis === 'row' ? 'h' : 'v'] === 'fill' || input.node.constraints?.horizontal === STRETCHED

const statedShare = (input: {
  readonly design: Ref
  readonly page: Ref
  readonly node: FomNode
  readonly parent: FomNode | null
  readonly dom: DomNode
  readonly pageParent: DomNode | null
}): readonly Stated[] => {
  const axis = input.parent?.autoLayout?.axis
  if (axis === undefined || input.parent === null || input.pageParent === null) return []
  if (!claimsAShareOfIts({node: input.node, axis})) return []
  return [
    {
      design: input.design,
      page: input.page,
      channel: 'area',
      property: FILLED_SHARE,
      spacing: null,
      inset: null,
      size: null,
      share: {
        design: shareOfIts({node: input.node.box, parent: input.parent.box, axis}),
        page: shareOfIts({node: input.dom.box, parent: input.pageParent.box, axis}),
      },
      separation: null,
      paint: null,
      words: null,
    },
  ]
}

const statedPaint = (input: {
  readonly design: Ref
  readonly page: Ref
  readonly node: FomNode
  readonly style: CssomNode | undefined
}): readonly Stated[] => {
  const fill = readDesignFill(input.node)
  if (fill === null) return []
  const built = readPageFill(input.style, fill.surface)
  if (built === null) return []
  return [
    {
      design: input.design,
      page: input.page,
      channel: 'color',
      property: paintProperty(fill.surface),
      spacing: null,
      inset: null,
      size: null,
      separation: null,
      paint: {design: fill.color, page: built, surface: fill.surface, variable: fill.variable},
      words: null,
      share: null,
    },
  ]
}

type StatedEdge = {
  readonly design: Ref
  readonly page: Ref
  readonly stroke: FomStroke
  readonly colour: Components | null
  readonly widthProperty: string
  readonly colourProperty: string
  readonly weight: number
  readonly width: number
  readonly painted: string | null
}

const statedEdge = (input: StatedEdge): readonly Stated[] => {
  const widths: Stated = {
    design: input.design,
    page: input.page,
    channel: 'length',
    property: input.widthProperty,
    spacing: null,
    inset: null,
    size: {design: input.weight, page: input.width, read: DECLARED},
    separation: null,
    paint: null,
    words: null,
    share: null,
  }
  if (input.colour === null || input.painted === null || input.width <= NONE) return [widths]
  return [
    widths,
    {
      design: input.design,
      page: input.page,
      channel: 'color',
      property: input.colourProperty,
      spacing: null,
      inset: null,
      size: null,
      separation: null,
      paint: {
        design: input.colour,
        page: input.painted,
        surface: EDGE,
        variable: readSolidBinding(input.stroke.paints),
      },
      words: null,
      share: null,
    },
  ]
}

const statedVectorStroke = (input: {
  readonly design: Ref
  readonly page: Ref
  readonly stroke: FomStroke
  readonly colour: Components | null
  readonly style: CssomNode | undefined
}): readonly Stated[] => {
  const drawn = input.style === undefined ? null : readVectorStroke(input.style.properties)
  if (drawn === null) return []
  return statedEdge({
    design: input.design,
    page: input.page,
    stroke: input.stroke,
    colour: input.colour,
    widthProperty: STROKE_WIDTH,
    colourProperty: STROKE_PAINT,
    weight: input.stroke.weight,
    width: drawn.width,
    painted: drawn.colour,
  })
}

const statedBorder = (input: {
  readonly design: Ref
  readonly page: Ref
  readonly stroke: FomStroke
  readonly colour: Components | null
  readonly style: CssomNode | undefined
}): readonly Stated[] =>
  INSET_SIDES.flatMap((side): readonly Stated[] => {
    const drawn = input.style?.properties[borderWidthProperty(side)]
    const width = drawn === undefined ? null : readLengthPx(drawn)
    if (width === null) return []
    return statedEdge({
      design: input.design,
      page: input.page,
      stroke: input.stroke,
      colour: input.colour,
      widthProperty: borderWidthProperty(side),
      colourProperty: borderColourProperty(side),
      weight: input.stroke.sides?.[side] ?? input.stroke.weight,
      width,
      painted: input.style?.properties[borderColourProperty(side)] ?? null,
    })
  })

const statedStroke = (input: {
  readonly design: Ref
  readonly page: Ref
  readonly node: FomNode
  readonly dom: DomNode
  readonly style: CssomNode | undefined
}): readonly Stated[] => {
  const {stroke} = input.node
  if (stroke === null) return []
  const read = {
    design: input.design,
    page: input.page,
    stroke,
    colour: readSolidComponents(stroke.paints),
    style: input.style,
  }
  return drawsItsEdgeAsAVector(input.dom.tag) ? statedVectorStroke(read) : statedBorder(read)
}

const castLengths = (style: CssomNode | undefined): readonly number[] | null => {
  const value = style?.properties[BOX_SHADOW_PROPERTY]
  if (value === undefined) return null
  if (value.trim() === CAST_NOTHING) return UNCAST
  const cast = castShadow(value)
  if (cast === null) return null
  return cast.lengths.length === NONE ? UNCAST : cast.lengths
}

type Apart = {readonly design: number; readonly page: number}

const widestApart = (design: readonly (number | null)[], page: readonly number[]): Apart | null => {
  const compared = design.flatMap((px, at): readonly Apart[] => {
    const built = page[at]
    return built === undefined || px === null ? [] : [{design: px, page: built}]
  })
  const [first, ...rest] = compared
  if (first === undefined) return null
  return rest.reduce(
    (held, one) => (Math.abs(one.design - one.page) > Math.abs(held.design - held.page) ? one : held),
    first,
  )
}

const firstShadow = (node: FomNode): FomShadow | null =>
  node.effects.find((effect): effect is FomShadow => 'blur' in effect) ?? null

const statedShadow = (input: {
  readonly design: Ref
  readonly page: Ref
  readonly node: FomNode
  readonly style: CssomNode | undefined
}): readonly Stated[] => {
  const shadow = firstShadow(input.node)
  if (shadow === null) return []
  const lengths = castLengths(input.style)
  const apart = lengths === null ? null : widestApart(castPlaces(shadow), lengths)
  if (apart === null) return []
  return [
    {
      design: input.design,
      page: input.page,
      channel: 'length',
      property: BOX_SHADOW_PROPERTY,
      spacing: null,
      inset: null,
      size: {...apart, read: DECLARED},
      separation: null,
      paint: null,
      words: null,
      share: null,
    },
  ]
}

const statedWords = (input: {
  readonly design: Ref
  readonly page: Ref
  readonly node: FomNode
  readonly dom: DomNode
  readonly parents: Ancestry
}): readonly Stated[] => {
  const words = readWords({node: input.node, dom: input.dom, parents: input.parents})
  if (words === null) return []
  return [
    {
      design: input.design,
      page: input.page,
      channel: 'text',
      property: TEXT_PROPERTY,
      spacing: null,
      inset: null,
      size: null,
      share: null,
      separation: null,
      paint: null,
      words,
    },
  ]
}

const statedInsets = (compared: Compared): readonly Stated[] => {
  const gaps = gapSides({node: compared.node, dom: compared.dom, style: compared.style, axis: compared.axis})
  if (gaps === null) return []
  return INSET_SIDES.flatMap((side): readonly Stated[] => {
    const inset = insetBetween({gaps, node: compared.node, style: compared.style, side})
    if (inset === null) return []
    return [
      {
        design: compared.design,
        page: compared.page,
        channel: 'length',
        property: padProperty(side),
        spacing: null,
        inset,
        size: null,
        separation: null,
        paint: null,
        words: null,
        share: null,
      },
    ]
  })
}

const pairedEdges = (mapping: Mapping): readonly Edge[] =>
  mapping.edges.filter((edge) => {
    if (edge.kind !== 'fom-dom') return false
    const standing = mapping.at(edgeStanding(edge))
    return standing !== null && PAIRED.includes(standing.state)
  })

const readAnchors = (paired: readonly Edge[]): ReadonlyMap<string, string> =>
  new Map(paired.filter(anchorsItsPair).map((edge): [string, string] => [edge.right.key, edge.left.key]))

const APART = '\u0000'

const partProperty = (input: {readonly property: string; readonly design: string}): string =>
  `${input.property}${APART}${input.design}`

export const readStated = (reading: StatedReading): StatedTree => {
  const designParents = readParents(reading.design)
  const pageParents = readParents(reading.page.dom)
  const paired = pairedEdges(reading.mapping)
  const anchors = readAnchors(paired)
  const stated = paired.flatMap((edge): readonly Stated[] => {
    const node = reading.design.byKey[edge.left.key]
    const dom = reading.page.dom.byKey[edge.right.key]
    if (node === undefined || dom === undefined) return []
    const style = reading.page.cssom.byKey[edge.right.key]
    const typed = [
      ...statedType({design: edge.left, page: edge.right, node, style}),
      ...statedPaint({design: edge.left, page: edge.right, node, style}),
      ...statedWords({design: edge.left, page: edge.right, node, dom, parents: pageParents}),
      ...statedStroke({design: edge.left, page: edge.right, node, dom, style}),
      ...statedRadius({design: edge.left, page: edge.right, node, style}),
      ...statedShare({
        design: edge.left,
        page: edge.right,
        node,
        parent: designParents.get(edge.left.key) ?? null,
        dom,
        pageParent: pageParents.get(edge.right.key) ?? null,
      }),
      ...statedFixed({
        design: edge.left,
        page: edge.right,
        node,
        parent: designParents.get(edge.left.key) ?? null,
        dom,
      }),
      ...statedShadow({design: edge.left, page: edge.right, node, style}),
      ...statedSmallestChild({design: edge.left, page: edge.right, node, dom}),
      ...statedGapLength({design: edge.left, page: edge.right, node, dom, style}),
    ]
    const axis = node.autoLayout?.axis
    const designParent = designParents.get(edge.left.key)
    const pageParent = pageParents.get(edge.right.key)
    if (axis === undefined || designParent === undefined || pageParent === undefined) return typed
    const parentAxis = designParent.autoLayout?.axis ?? axis
    const spacing = spacingBetween({
      levels: {node, parent: designParent, axis, parentAxis},
      page: {node: dom, parent: pageParent},
      styles: {node: style, parent: reading.page.cssom.byKey[pageParent.key]},
    })
    const gap: Stated = {
      design: edge.left,
      page: edge.right,
      channel: 'length',
      property: GAP_PROPERTY,
      spacing,
      inset: null,
      size: null,
      separation: null,
      paint: null,
      words: null,
      share: null,
    }
    const insets = statedInsets({design: edge.left, page: edge.right, node, dom, style, axis})
    return gap.spacing === null ? [...typed, ...insets] : [...typed, gap, ...insets]
  })
  const byPage: Record<string, Record<string, Stated>> = {}
  for (const one of stated) {
    const held = byPage[one.page.key] ?? {}
    const states =
      anchors.get(one.page.key) === one.design.key
        ? one.property
        : partProperty({property: one.property, design: one.design.key})
    held[states] = one
    byPage[one.page.key] = held
  }
  return {byPage}
}

type Asked = {
  readonly stated: StatedTree
  readonly key: string
  readonly property: string
  readonly design: string
}

const statedProperty = (input: Asked): string | null => {
  const held = input.stated.byPage[input.key]
  const part = partProperty({property: input.property, design: input.design})
  if (held?.[part] !== undefined) return part
  const one = held?.[input.property]
  if (one === undefined) return input.property
  return one.design.key === input.design ? input.property : null
}

const statedAt = (input: Asked): Stated | null => {
  const property = statedProperty(input)
  return property === null ? null : (input.stated.byPage[input.key]?.[property] ?? null)
}

export type Agreements = Readonly<Record<string, Readonly<Record<string, Agreement>>>>

export const scoreAgreements = (tree: StatedTree): Agreements =>
  Object.fromEntries(
    Object.entries(tree.byPage).map(([key, properties]) => [
      key,
      Object.fromEntries(Object.entries(properties).map(([property, one]) => [property, scoreStated(one)])),
    ]),
  )

const FILLED_SHARE = 'filled-share'

export type Shares = {readonly design: number; readonly page: number}

export const shareAt = (input: {
  readonly stated: StatedTree
  readonly key: string
  readonly design: string
}): Shares | null => statedAt({...input, property: FILLED_SHARE})?.share ?? null

export type Lengths = {readonly design: number; readonly page: number; readonly read: Read}

export type DesignLength = {readonly px: number; readonly read: Read}

export const designLengthAt = (input: Asked): DesignLength | null => {
  const one = statedAt(input)
  if (one === null) return null
  if (one.size !== null) return {px: one.size.design, read: one.size.read}
  if (one.inset !== null) return {px: one.inset.design.around, read: DECLARED}
  if (one.spacing !== null) return {px: one.spacing.design.inside, read: MEASURED}
  return null
}

export const keepsItsSmallestChild = (input: {
  readonly stated: StatedTree
  readonly key: string
  readonly design: string
}): boolean => {
  const one = statedAt({...input, property: SMALLEST_CHILD_WIDTH})
  if (one === null || one.size === null) return true
  return one.size.page >= one.size.design
}

export const lengthAt = (input: Asked): Lengths | null => {
  const one = statedAt(input)
  if (one === null) return null
  if (one.inset !== null) return {design: one.inset.design.around, page: one.inset.page.around, read: DECLARED}
  if (one.spacing !== null) return {design: one.spacing.design.inside, page: one.spacing.page.inside, read: MEASURED}
  return null
}

export const agreementAt = (input: {
  readonly agreements: Agreements
  readonly key: string
  readonly property: string
}): Agreement => input.agreements[input.key]?.[input.property] ?? UNSTATED

export const agreementStatedAt = (input: Asked & {readonly agreements: Agreements}): Agreement => {
  const property = statedProperty(input)
  return property === null ? UNSTATED : agreementAt({agreements: input.agreements, key: input.key, property})
}
