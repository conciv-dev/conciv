import {RelationSchema, type Absent, type Ratio, type Spaced} from './amount.js'
import {paintProperty, readDesignFill, readPageFill, scoreColor} from '../check/color-scorer.js'
import {readDifference, readDomParents, readWords, type Ancestry} from '../check/text-scorer.js'
import type {Escape} from './escape.js'
import type {Align, Bleed, Fill, Flow, Gap, Pad} from './flow.js'
import type {Hint} from './hint.js'
import {ARRANGEMENTS, type Arrangement, type Reflow} from './reflow.js'
import type {Media} from './media.js'
import type {Text} from './text.js'
import type {Paint, Type} from './type.js'
import type {Dialect, Resolved} from '../model/dialect.js'
import {INSET_SIDES, type Axis, type Box, type InsetSide, type Insets} from '../model/geometry.js'
import {edgeStanding, type Mapping} from '../model/mapping.js'
import type {AutoLayout, CssomNode, DomNode, FomNode, FomReflow} from '../model/nodes.js'
import type {FomPaint} from '../model/paint.js'
import type {Ref} from '../model/ref.js'
import type {Tree} from '../model/tree.js'
import {hasArea} from '../pairing/placement.js'
import {MEASURED_TOLERANCES} from '../pairing/tolerances.js'
import {PROPOSED_UNIT} from '../resolve/ladder-resolver.js'
import type {Unit} from '../resolve/unit-fit.js'
import type {Resolver} from '../services/resolver.js'
import type {Region} from '../tools/schemas.js'
import {readLengthPx} from '../vocabulary/css-harvest.js'

const NO_LENGTH = 0

const NOTHING = 0

const ONCE = 1

const EDGES = 2

const PERCENT = 100

const PAIRED: readonly string[] = ['matched', 'tentative']

const SHARE_BAND = Number.parseFloat(MEASURED_TOLERANCES.areaOverlapPercent) / PERCENT

const {lengthPx} = MEASURED_TOLERANCES

const keysOfTree = (tree: Tree<FomNode>): ReadonlyMap<FomNode, string> =>
  new Map(Object.entries(tree.byKey).map(([key, node]): [FomNode, string] => [node, key]))

export const readRegionKeys = (tree: Tree<FomNode>, region: Region): ReadonlySet<string> => {
  const keys = keysOfTree(tree)
  const under = tree.byKey[region.key]
  const held = new Set<string>()
  if (under === undefined) return held
  const walk = (node: FomNode) => {
    const key = keys.get(node)
    if (key !== undefined) held.add(key)
    for (const child of node.children) walk(child)
  }
  walk(under)
  return held
}

export type HintReading = {
  readonly design: Tree<FomNode>
  readonly page: Tree<DomNode>
  readonly cssom: Tree<CssomNode> | null
  readonly mapping: Mapping
  readonly dialect: Dialect
  readonly resolver: Resolver
  readonly unit: Unit | null
  readonly region: Region
}

export type Span = {readonly start: number; readonly size: number}

type Amounted = {readonly amount: Spaced} | {readonly escape: Escape}

const ABSENT: Absent = 'none'

type Placed = {readonly node: FomNode; readonly dom: DomNode}

export const along = (box: Box, axis: Axis): Span =>
  axis === 'row' ? {start: box.x, size: box.w} : {start: box.y, size: box.h}

const hugs = (boxes: readonly Box[]): Box | null => {
  const [first, ...rest] = boxes
  if (first === undefined) return null
  return rest.reduce((held, box) => {
    const x = Math.min(held.x, box.x)
    const y = Math.min(held.y, box.y)
    return {x, y, w: Math.max(held.x + held.w, box.x + box.w) - x, h: Math.max(held.y + held.h, box.y + box.h) - y}
  }, first)
}

export const readInsets = (outer: Box, inner: Box): Insets => ({
  top: inner.y - outer.y,
  right: outer.x + outer.w - (inner.x + inner.w),
  bottom: outer.y + outer.h - (inner.y + inner.h),
  left: inner.x - outer.x,
})

export const bleedingSides = (insets: Insets): readonly InsetSide[] =>
  INSET_SIDES.filter((side) => insets[side] < -lengthPx)

type ImagePaint = Extract<FomPaint, {readonly layer: 'image'}>

export const readImagePaint = (node: FomNode): ImagePaint | null =>
  node.fills.reduce<ImagePaint | null>((held, fill) => held ?? (fill.layer === 'image' ? fill : null), null)

export const statesMedia = (node: FomNode): boolean => node.kind === 'image' || readImagePaint(node) !== null

const NOTHING_ASKED = 0

export const readSmallestGap = (sides: readonly Span[]): number | null => {
  const ordered = sides.toSorted((left, right) => left.start - right.start)
  const gaps = ordered.flatMap((side, at) => {
    const previous = ordered[at - 1]
    return previous === undefined ? [] : [side.start - (previous.start + previous.size)]
  })
  return gaps.length === 0 ? null : Math.min(...gaps)
}

const escapes = (input: {
  readonly target: Ref
  readonly design: Ref
  readonly property: string
  readonly px: number
  readonly why: string
}) => ({kind: 'escape', ...input}) satisfies Escape

const authoredCount = (input: {readonly name: string; readonly multiple: number}): string =>
  input.multiple === ONCE ? `var(${input.name})` : `calc(var(${input.name}) * ${input.multiple})`

const written = (form: string): boolean => form.trim() !== ''

const readAmounted = (input: {
  readonly resolved: Resolved
  readonly target: Ref
  readonly design: Ref
  readonly property: string
}): Amounted | null => {
  const {resolved} = input
  if (resolved.tier === 'token')
    return written(resolved.authored) ? {amount: {token: resolved.token, as: resolved.authored}} : null
  if (resolved.tier === 'utility')
    return written(resolved.className) ? {amount: {token: resolved.className, as: resolved.className}} : null
  if (resolved.tier === 'unit') {
    const {name} = resolved.declaration
    if (resolved.multiple === NOTHING) return null
    return {amount: {token: name, as: authoredCount({name, multiple: resolved.multiple})}}
  }
  if (resolved.tier === 'escape') {
    if (resolved.px === NO_LENGTH) return null
    return {
      escape: escapes({
        target: input.target,
        design: input.design,
        property: input.property,
        px: resolved.px,
        why: resolved.why,
      }),
    }
  }
  const relation = RelationSchema.safeParse(resolved.value)
  return relation.success ? {amount: relation.data} : null
}

const countsTheUnit = (amount: Spaced): boolean => typeof amount !== 'string' && amount.token === PROPOSED_UNIT

const countsFromTheUnit = (hint: Hint): boolean => {
  if (hint.kind === 'gap') return countsTheUnit(hint.amount)
  if (hint.kind === 'pad') return INSET_SIDES.some((side) => hint[side] !== null && countsTheUnit(hint[side]))
  return false
}

const declareUnit = (input: {readonly unit: Unit; readonly target: Ref; readonly design: Ref}): Escape => {
  const {unit} = input
  const left = unit.residuals.length === NOTHING ? '' : `, and does not explain ${unit.residuals.join('px, ')}px`
  return escapes({
    target: input.target,
    design: input.design,
    property: PROPOSED_UNIT,
    px: unit.base,
    why: `the design states ${unit.stated} spacings and ${unit.explained} of them are whole multiples of ${unit.base}px${left}; declare ${PROPOSED_UNIT}: ${unit.base}px once at the root, and every spacing below is a count of it`,
  })
}

const readFlow = (input: {readonly target: Ref; readonly design: Ref; readonly layout: AutoLayout}): Flow => ({
  kind: 'flow',
  target: input.target,
  design: input.design,
  axis: input.layout.axis,
  wrap: input.layout.wrap ? 'at-child-min' : 'none',
  align: input.layout.align,
  justify: input.layout.justify,
})

const SCROLLS: readonly string[] = ['scroll', 'auto']

const WHITESPACE = /\s+/u

const scrollsSideways = (style: CssomNode | null): boolean => {
  const held = style?.properties
  if (held === undefined) return false
  const [sideways] = (held['overflow-x'] ?? held['overflow'] ?? '').trim().split(WHITESPACE)
  return sideways !== undefined && SCROLLS.includes(sideways)
}

const readLines = (boxes: readonly Box[]): number => {
  const tops = boxes.map((box) => box.y).toSorted((left, right) => left - right)
  return tops.reduce((held, top, at) => {
    const above = tops[at - 1]
    return above === undefined || top - above > lengthPx ? held + ONCE : held
  }, NOTHING)
}

const childrenWithArea = (dom: DomNode): readonly DomNode[] => dom.children.filter(hasArea)

export const readArrangement = (input: {
  readonly dom: DomNode
  readonly style: CssomNode | null
}): Arrangement | null => {
  if (scrollsSideways(input.style)) return 'scroll'
  const boxes = childrenWithArea(input.dom).map((child) => child.box)
  if (boxes.length < EDGES) return null
  const lines = readLines(boxes)
  if (lines === boxes.length) return 'column'
  return lines === ONCE ? 'row' : 'wrap'
}

export const fitsEveryChild = (input: {readonly dom: DomNode; readonly minChildWidth: number | null}): boolean => {
  const min = input.minChildWidth
  if (min === null) return true
  const count = childrenWithArea(input.dom).length
  return count === NOTHING || count * min <= input.dom.box.w
}

const BECOMES: Readonly<Record<FomReflow['kind'], Arrangement>> = {stack: 'column', wrap: 'wrap', scroll: 'scroll'}

const whyItReads = (input: {
  readonly reflow: FomReflow
  readonly arranges: Arrangement
  readonly width: number
  readonly count: number
  readonly roomy: boolean
}): string => {
  const {kind, minChildWidth} = input.reflow
  if (!input.roomy)
    return `the design states ${kind} once a child would go under ${minChildWidth}px, and at ${input.width}px the page lays its children out as a ${input.arranges}`
  if (minChildWidth === null)
    return `the design states ${kind} without the width it holds from, so no measured width tells ${kind} from the ${input.arranges} the page lays out`
  return `at ${input.width}px every one of the ${input.count} children still keeps ${minChildWidth}px, so this width is consistent with ${kind} and does not establish it, and the ${ARRANGEMENTS.length} arrangements are indistinguishable here`
}

const readReflow = (input: {
  readonly target: Ref
  readonly design: Ref
  readonly reflow: FomReflow
  readonly dom: DomNode
  readonly style: CssomNode | null
}): readonly Hint[] => {
  const arranges = readArrangement({dom: input.dom, style: input.style})
  if (arranges === null) return []
  const becomes = BECOMES[input.reflow.kind]
  const roomy = fitsEveryChild({dom: input.dom, minChildWidth: input.reflow.minChildWidth})
  if (!roomy && arranges === becomes) return []
  const {minChildWidth} = input.reflow
  const hint: Reflow = {
    kind: 'reflow',
    target: input.target,
    design: input.design,
    on: 'container',
    at: minChildWidth === null ? null : Math.round(minChildWidth),
    becomes,
    arranges,
    order: null,
    why: whyItReads({
      reflow: input.reflow,
      arranges,
      width: input.dom.box.w,
      count: childrenWithArea(input.dom).length,
      roomy,
    }),
  }
  return [hint]
}

const readGap = (input: {
  readonly reading: HintReading
  readonly target: Ref
  readonly design: Ref
  readonly layout: AutoLayout
  readonly children: readonly Placed[]
  readonly parentGap: number | null
}): readonly Hint[] => {
  const wanted = input.layout.gap
  if (wanted === null || input.children.length < EDGES) return []
  const observed = readSmallestGap(input.children.map((child) => along(child.dom.box, input.layout.axis)))
  if (observed !== null && Math.abs(observed - wanted) <= lengthPx) return []
  const axis = input.layout.wrap ? 'both' : input.layout.axis
  const statesAGap = (amount: Spaced): readonly Hint[] => {
    const gap: Gap = {kind: 'gap', target: input.target, design: input.design, amount, axis}
    return [gap]
  }
  if (wanted === NO_LENGTH) return statesAGap(ABSENT)
  const property = input.layout.axis === 'row' ? 'column-gap' : 'row-gap'
  const amounted = readAmounted({
    resolved: input.reading.resolver.resolve({
      value: {property, px: wanted},
      dialect: input.reading.dialect,
      unit: input.reading.unit,
    }),
    target: input.target,
    design: input.design,
    property,
  })
  if (amounted === null) return []
  const sharesItsParentsGap = input.parentGap !== null && Math.abs(input.parentGap - wanted) <= lengthPx
  if ('escape' in amounted && !sharesItsParentsGap) return [amounted.escape]
  return statesAGap('escape' in amounted ? 'equal' : amounted.amount)
}

type Ends = {readonly leading: InsetSide; readonly trailing: InsetSide}

const SIDES_OF_AXIS: Readonly<Record<Axis, Ends>> = {
  row: {leading: 'left', trailing: 'right'},
  column: {leading: 'top', trailing: 'bottom'},
}

const CROSS_AXIS: Readonly<Record<Axis, Axis>> = {row: 'column', column: 'row'}

type Packed = {readonly leading: boolean; readonly trailing: boolean}

const PACKED_AT_NEITHER_END: Packed = {leading: false, trailing: false}

const PACKED_BY_JUSTIFY: Readonly<Record<Flow['justify'], Packed>> = {
  start: {leading: true, trailing: false},
  end: {leading: false, trailing: true},
  center: PACKED_AT_NEITHER_END,
  between: {leading: true, trailing: true},
  around: PACKED_AT_NEITHER_END,
}

const PACKED_BY_ALIGN: Readonly<Record<Flow['align'], Packed>> = {
  start: {leading: true, trailing: false},
  end: {leading: false, trailing: true},
  center: PACKED_AT_NEITHER_END,
  stretch: {leading: true, trailing: true},
  baseline: PACKED_AT_NEITHER_END,
}

const packedAlongTheAxis = (input: {readonly layout: AutoLayout; readonly inside: number}): Packed =>
  input.layout.justify === 'between' && input.inside < EDGES
    ? PACKED_BY_JUSTIFY.start
    : PACKED_BY_JUSTIFY[input.layout.justify]

const sidesTheBoxesCanTell = (input: {
  readonly layout: AutoLayout
  readonly inside: number
}): ReadonlySet<InsetSide> => {
  const main = SIDES_OF_AXIS[input.layout.axis]
  const cross = SIDES_OF_AXIS[CROSS_AXIS[input.layout.axis]]
  const lengthwise = packedAlongTheAxis(input)
  const crosswise = input.layout.wrap ? PACKED_AT_NEITHER_END : PACKED_BY_ALIGN[input.layout.align]
  return new Set<InsetSide>([
    ...(lengthwise.leading ? [main.leading] : []),
    ...(lengthwise.trailing ? [main.trailing] : []),
    ...(crosswise.leading ? [cross.leading] : []),
    ...(crosswise.trailing ? [cross.trailing] : []),
  ])
}

const statedPad = (style: CssomNode | null, side: InsetSide): number | null => {
  const value = style?.properties[`padding-${side}`]
  return value === undefined ? null : readLengthPx(value)
}

const observedPad = (input: {
  readonly style: CssomNode | null
  readonly side: InsetSide
  readonly insets: Insets | null
  readonly tellable: ReadonlySet<InsetSide>
}): number | null => {
  const stated = statedPad(input.style, input.side)
  if (stated !== null) return stated
  if (input.insets === null || !input.tellable.has(input.side)) return null
  return input.insets[input.side]
}

const containsItsChildren = (insets: Insets): boolean => INSET_SIDES.every((side) => insets[side] >= -lengthPx)

const readContainedInsets = (outer: Box, inner: Box | null): Insets | null => {
  if (inner === null) return null
  const insets = readInsets(outer, inner)
  return containsItsChildren(insets) ? insets : null
}

const readPad = (input: {
  readonly reading: HintReading
  readonly target: Ref
  readonly design: Ref
  readonly dom: DomNode
  readonly style: CssomNode | null
  readonly layout: AutoLayout
}): readonly Hint[] => {
  const wanted = input.layout.padding
  if (wanted === null) return []
  const inside = input.dom.children.filter(hasArea)
  const insets = readContainedInsets(input.dom.box, hugs(inside.map((child) => child.box)))
  const tellable = sidesTheBoxesCanTell({layout: input.layout, inside: inside.length})
  const resolve = (property: string, px: number) =>
    readAmounted({
      resolved: input.reading.resolver.resolve({
        value: {property, px},
        dialect: input.reading.dialect,
        unit: input.reading.unit,
      }),
      target: input.target,
      design: input.design,
      property,
    })
  const asked = INSET_SIDES.flatMap((side: InsetSide) => {
    const observed = observedPad({style: input.style, side, insets, tellable})
    if (observed === null || Math.abs(observed - wanted[side]) <= lengthPx) return []
    const amounted: Amounted | null =
      wanted[side] === NO_LENGTH ? {amount: ABSENT} : resolve(`padding-${side}`, wanted[side])
    return [[side, amounted] as const]
  })
  if (asked.length === NOTHING_ASKED) return []
  const refused = asked.flatMap(([, amounted]) => (amounted !== null && 'escape' in amounted ? [amounted.escape] : []))
  if (refused.length > NOTHING_ASKED) return refused
  const sides = new Map<InsetSide, Spaced>(
    asked.flatMap(([side, amounted]) =>
      amounted === null || 'escape' in amounted ? [] : [[side, amounted.amount] as const],
    ),
  )
  if (sides.size === NOTHING_ASKED) return []
  const pad: Pad = {
    kind: 'pad',
    target: input.target,
    design: input.design,
    top: sides.get('top') ?? null,
    right: sides.get('right') ?? null,
    bottom: sides.get('bottom') ?? null,
    left: sides.get('left') ?? null,
  }
  return [pad]
}

const GROWTH_WORDS: Readonly<Record<string, string>> = {fill: 'FILL', hug: 'HUG'}

const readGrowthWord = (input: {readonly node: FomNode; readonly parent: FomNode}): string | null => {
  const layout = input.parent.autoLayout
  const sizing = input.node.sizing
  if (layout !== null && sizing !== null) return GROWTH_WORDS[layout.axis === 'row' ? sizing.h : sizing.v] ?? null
  return input.node.constraints?.horizontal === 'stretch' ? 'STRETCH' : null
}

const readFill = (input: {
  readonly reading: HintReading
  readonly target: Ref
  readonly design: Ref
  readonly node: FomNode
  readonly dom: DomNode
  readonly parent: Placed
}): readonly Hint[] => {
  const word = readGrowthWord({node: input.node, parent: input.parent.node})
  if (word === null) return []
  const axis = input.parent.node.autoLayout?.axis ?? 'row'
  const wanted = along(input.node.box, axis).size / Math.max(along(input.parent.node.box, axis).size, 1)
  const built = along(input.dom.box, axis).size / Math.max(along(input.parent.dom.box, axis).size, 1)
  const grows = word !== 'HUG'
  if (grows ? built >= wanted - SHARE_BAND : built <= wanted + SHARE_BAND) return []
  const resolved = input.reading.resolver.resolve({
    value: {property: 'flex', text: word},
    dialect: input.reading.dialect,
    unit: input.reading.unit,
  })
  if (resolved.tier !== 'intrinsic') return []
  const share = RelationSchema.safeParse(resolved.value)
  if (!share.success) return []
  const fill: Fill = {
    kind: 'fill',
    target: input.target,
    design: input.design,
    share: share.data,
    basis: 'content',
  }
  return [fill]
}

const readAlign = (input: {
  readonly target: Ref
  readonly design: Ref
  readonly node: FomNode
  readonly dom: DomNode
  readonly parent: Placed
  readonly siblings: readonly Placed[]
}): readonly Hint[] => {
  const layout = input.parent.node.autoLayout
  if (layout === null) return []
  const ordered = input.siblings.toSorted(
    (left, right) => along(left.node.box, layout.axis).start - along(right.node.box, layout.axis).start,
  )
  const at = ordered.findIndex((placed) => placed.node === input.node)
  const previous = ordered[at - 1]
  if (at !== ordered.length - 1 || previous === undefined) return []
  const slack = (before: Box, box: Box) => {
    const left = along(before, layout.axis)
    return along(box, layout.axis).start - (left.start + left.size)
  }
  const pushed = (layout.gap ?? NO_LENGTH) + lengthPx
  if (slack(previous.node.box, input.node.box) <= pushed) return []
  if (slack(previous.dom.box, input.dom.box) > pushed) return []
  const align: Align = {kind: 'align', target: input.target, design: input.design, push: 'end'}
  return [align]
}

export const FONT_SIZE = 'font-size'

const readTypeSize = (style: CssomNode | null): number | null => {
  const value = style?.properties[FONT_SIZE]
  return value === undefined ? null : readLengthPx(value)
}

const readType = (input: {
  readonly reading: HintReading
  readonly target: Ref
  readonly design: Ref
  readonly node: FomNode
  readonly style: CssomNode | null
}): readonly Hint[] => {
  const stated = input.node.text?.typography.size
  const built = readTypeSize(input.style)
  if (stated === undefined || built === null || Math.abs(built - stated) <= lengthPx) return []
  const amounted = readAmounted({
    resolved: input.reading.resolver.resolve({
      value: {property: FONT_SIZE, px: stated},
      dialect: input.reading.dialect,
      unit: input.reading.unit,
    }),
    target: input.target,
    design: input.design,
    property: FONT_SIZE,
  })
  if (amounted === null) return []
  if ('escape' in amounted) return [amounted.escape]
  const {amount} = amounted
  if (typeof amount === 'string')
    return [
      escapes({
        target: input.target,
        design: input.design,
        property: FONT_SIZE,
        px: stated,
        why: `the project answers ${FONT_SIZE} with ${amount}, a relation, and a type step is a token`,
      }),
    ]
  const type: Type = {
    kind: 'type',
    target: input.target,
    design: input.design,
    token: amount,
    measure: null,
    lines: null,
    trim: null,
  }
  return [type]
}

const readSays = (input: {
  readonly target: Ref
  readonly design: Ref
  readonly node: FomNode
  readonly dom: DomNode
  readonly parents: Ancestry
}): readonly Hint[] => {
  const words = readWords({node: input.node, dom: input.dom, parents: input.parents})
  if (words === null) return []
  const difference = readDifference(words)
  if (difference === null) return []
  const text: Text = {
    kind: 'text',
    target: input.target,
    design: input.design,
    says: words.design,
    renders: words.page,
    difference,
  }
  return [text]
}

const readPaint = (input: {
  readonly reading: HintReading
  readonly target: Ref
  readonly design: Ref
  readonly node: FomNode
  readonly style: CssomNode | null
}): readonly Hint[] => {
  const fill = readDesignFill(input.node)
  if (fill === null) return []
  const built = readPageFill(input.style ?? undefined, fill.surface)
  if (built === null) return []
  if (scoreColor({design: fill.color, page: built, surface: fill.surface}) !== 'differs') return []
  const property = paintProperty(fill.surface)
  const resolved = input.reading.resolver.resolve({
    value: {property, color: fill.color},
    dialect: input.reading.dialect,
    unit: input.reading.unit,
  })
  if (resolved.tier === 'escape')
    return [
      escapes({
        target: input.target,
        design: input.design,
        property,
        px: resolved.px,
        why: resolved.why,
      }),
    ]
  if (resolved.tier !== 'token') return []
  const paint: Paint = {
    kind: 'paint',
    target: input.target,
    design: input.design,
    stack: [{layer: 'solid', color: {token: resolved.token, as: resolved.authored}}],
  }
  return [paint]
}

const HEIGHT = 'height'

const readRatio = (box: Box): Ratio | null =>
  box.w > NO_LENGTH && box.h > NO_LENGTH ? `${String(box.w)} / ${String(box.h)}` : null

const namedSize = (amounted: Amounted | null): Media['size'] => {
  if (amounted === null || 'escape' in amounted) return null
  return typeof amounted.amount === 'string' ? null : amounted.amount
}

const refusedLength = (amounted: Amounted | null): readonly Escape[] =>
  amounted !== null && 'escape' in amounted ? [amounted.escape] : []

const readMedia = (input: {
  readonly reading: HintReading
  readonly target: Ref
  readonly design: Ref
  readonly node: FomNode
  readonly dom: DomNode
}): readonly Hint[] => {
  const {node} = input
  if (!statesMedia(node)) return []
  const ratio = readRatio(node.box)
  if (ratio === null) return []
  const paint = readImagePaint(node)
  const amounted = readAmounted({
    resolved: input.reading.resolver.resolve({
      value: {property: HEIGHT, px: node.box.h},
      dialect: input.reading.dialect,
      unit: input.reading.unit,
    }),
    target: input.target,
    design: input.design,
    property: HEIGHT,
  })
  const media: Media = {
    kind: 'media',
    target: input.target,
    design: input.design,
    as: paint !== null && node.children.some(hasArea) ? 'background' : 'photo',
    ratio,
    size: namedSize(amounted),
    fit: paint === null ? null : paint.fit,
    decorative: input.dom.marks[0]?.decorative ?? null,
  }
  return [...refusedLength(amounted), media]
}

const INLINE_SIDES: readonly InsetSide[] = ['left', 'right']

const BLOCK_SIDES: readonly InsetSide[] = ['top', 'bottom']

export const readBleedEdge = (sides: readonly InsetSide[]): Bleed['edge'] => {
  const inline = sides.some((side) => INLINE_SIDES.includes(side))
  const block = sides.some((side) => BLOCK_SIDES.includes(side))
  if (inline && block) return 'both'
  return inline ? 'inline' : 'block'
}

export const spokenBleed = (insets: Insets, sides: readonly InsetSide[]): string =>
  sides.map((side) => `${String(Math.round(-insets[side]))}px past the ${side}`).join(' and ')

const readBleed = (input: {
  readonly reading: HintReading
  readonly target: Ref
  readonly design: Ref
  readonly node: FomNode
  readonly parent: Placed
}): readonly Hint[] => {
  const insets = readInsets(input.parent.node.box, input.node.box)
  const sides = bleedingSides(insets)
  if (sides.length === NOTHING) return []
  const frame = input.parent.node === input.reading.design.root ? 'viewport' : 'container'
  const bleed: Bleed = {
    kind: 'bleed',
    target: input.target,
    design: input.design,
    edge: readBleedEdge(sides),
    to: frame,
    why: `the design runs ${spokenBleed(insets, sides)} of the ${frame === 'viewport' ? 'root frame' : 'frame'} it sits in`,
  }
  return [bleed]
}

export const readHints = (reading: HintReading): readonly Hint[] => {
  const keys = keysOfTree(reading.design)
  const partnered = new Map(
    reading.mapping.edges.flatMap((edge) => {
      if (edge.kind !== 'fom-dom') return []
      const standing = reading.mapping.at(edgeStanding(edge))
      if (standing === null || !PAIRED.includes(standing.state)) return []
      const dom = reading.page.byKey[edge.right.key]
      const node = reading.design.byKey[edge.left.key]
      if (dom === undefined || node === undefined) return []
      return [[edge.left.key, {node, dom, ref: edge.right, design: edge.left}] as const]
    }),
  )
  const place = (node: FomNode): Placed | null => {
    const key = keys.get(node)
    const found = key === undefined ? undefined : partnered.get(key)
    return found === undefined ? null : {node: found.node, dom: found.dom}
  }
  const placedChildren = (node: FomNode): readonly Placed[] =>
    node.children.flatMap((child) => {
      const placed = place(child)
      return placed === null ? [] : [placed]
    })
  const parents = new Map<string, FomNode>()
  for (const node of Object.values(reading.design.byKey))
    for (const child of node.children) {
      const at = keys.get(child)
      if (at !== undefined) parents.set(at, node)
    }
  const pageParents = readDomParents(reading.page)
  const held = readRegionKeys(reading.design, reading.region)
  const hints = [...held].flatMap((key): readonly Hint[] => {
    const found = partnered.get(key)
    if (found === undefined) return []
    const {node, dom, ref: target, design} = found
    const layout = node.autoLayout
    const children = placedChildren(node)
    const style = reading.cssom?.byKey[dom.key] ?? null
    const typed = [
      ...readType({reading, target, design, node, style}),
      ...readPaint({reading, target, design, node, style}),
      ...readSays({target, design, node, dom, parents: pageParents}),
      ...readMedia({reading, target, design, node, dom}),
      ...(node.reflow === null ? [] : readReflow({target, design, reflow: node.reflow, dom, style})),
    ]
    const container =
      layout === null
        ? []
        : [
            readFlow({target, design, layout}),
            ...readGap({
              reading,
              target,
              design,
              layout,
              children,
              parentGap: parents.get(key)?.autoLayout?.gap ?? null,
            }),
            ...readPad({reading, target, design, dom, style, layout}),
          ]
    const owner = parents.get(key)
    const parent = owner === undefined ? null : place(owner)
    if (parent === null) return [...typed, ...container]
    return [
      ...typed,
      ...container,
      ...readFill({reading, target, design, node, dom, parent}),
      ...readAlign({target, design, node, dom, parent, siblings: placedChildren(parent.node)}),
      ...readBleed({reading, target, design, node, parent}),
    ]
  })
  const {unit} = reading
  const first = hints.find((hint) => 'target' in hint)
  const stated = partnered.get(reading.region.key)
  const root =
    stated === undefined
      ? first === undefined
        ? null
        : {target: first.target, design: first.design}
      : {target: stated.ref, design: stated.design}
  if (unit === null || root === null || !hints.some(countsFromTheUnit)) return hints
  return [declareUnit({unit, target: root.target, design: root.design}), ...hints]
}
