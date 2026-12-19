import {RelationSchema, type Amount} from '../hints/amount.js'
import type {Escape} from '../hints/escape.js'
import type {Align, Fill, Flow, Gap, Pad} from '../hints/flow.js'
import type {Hint} from '../hints/hint.js'
import type {Dialect, Resolved} from '../model/dialect.js'
import type {Axis, Box, Insets} from '../model/geometry.js'
import type {Mapping} from '../model/mapping.js'
import type {AutoLayout, DomNode, FomNode} from '../model/nodes.js'
import type {Ref} from '../model/ref.js'
import type {Tree} from '../model/tree.js'
import {MEASURED_TOLERANCES} from '../pairing/tolerances.js'
import type {Resolver} from '../services/resolver.js'
import {keysOfTree, readRegionKeys} from '../tools/design-check.js'
import type {Region} from '../tools/schemas.js'

const NO_LENGTH = 0

const EDGES = 2

const PERCENT = 100

const PAIRED: readonly string[] = ['matched', 'tentative']

const SHARE_BAND = Number.parseFloat(MEASURED_TOLERANCES.areaOverlapPercent) / PERCENT

const {alignmentPx, lengthPx} = MEASURED_TOLERANCES

export type HintReading = {
  readonly design: Tree<FomNode>
  readonly page: Tree<DomNode>
  readonly mapping: Mapping
  readonly dialect: Dialect
  readonly resolver: Resolver
  readonly region: Region
}

type Side = {readonly start: number; readonly size: number}

type Amounted = {readonly amount: Amount} | {readonly escape: Escape}

type Placed = {readonly node: FomNode; readonly dom: DomNode}

const along = (box: Box, axis: Axis): Side =>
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

const readInsets = (outer: Box, inner: Box): Insets => ({
  top: inner.y - outer.y,
  right: outer.x + outer.w - (inner.x + inner.w),
  bottom: outer.y + outer.h - (inner.y + inner.h),
  left: inner.x - outer.x,
})

const readBlock = (insets: Insets) => (insets.top + insets.bottom) / EDGES

const readInline = (insets: Insets) => (insets.left + insets.right) / EDGES

const symmetric = (insets: Insets) =>
  Math.abs(insets.top - insets.bottom) <= alignmentPx && Math.abs(insets.left - insets.right) <= alignmentPx

const readSmallestGap = (sides: readonly Side[]): number | null => {
  const ordered = sides.toSorted((left, right) => left.start - right.start)
  const gaps = ordered.flatMap((side, at) => {
    const previous = ordered[at - 1]
    return previous === undefined ? [] : [side.start - (previous.start + previous.size)]
  })
  return gaps.length === 0 ? null : Math.min(...gaps)
}

const escapes = (input: {readonly target: Ref; readonly property: string; readonly px: number; readonly why: string}) =>
  ({kind: 'escape', ...input}) satisfies Escape

const readAmounted = (input: {
  readonly resolved: Resolved
  readonly target: Ref
  readonly property: string
}): Amounted => {
  const {resolved} = input
  if (resolved.tier === 'token') return {amount: {token: resolved.token, as: resolved.authored}}
  if (resolved.tier === 'escape')
    return {escape: escapes({target: input.target, property: input.property, px: resolved.px, why: resolved.why})}
  const relation = RelationSchema.safeParse(resolved.value)
  if (relation.success) return {amount: relation.data}
  return {
    escape: escapes({
      target: input.target,
      property: input.property,
      px: NO_LENGTH,
      why: `${input.property} reads as ${resolved.value}, which an amount cannot carry`,
    }),
  }
}

const readFlow = (input: {readonly target: Ref; readonly layout: AutoLayout}): Flow => ({
  kind: 'flow',
  target: input.target,
  axis: input.layout.axis,
  wrap: input.layout.wrap ? 'at-child-min' : 'none',
  align: input.layout.align,
  justify: input.layout.justify,
})

const readGap = (input: {
  readonly reading: HintReading
  readonly target: Ref
  readonly layout: AutoLayout
  readonly children: readonly Placed[]
}): readonly Hint[] => {
  const wanted = input.layout.gap
  if (wanted === null || input.children.length < EDGES) return []
  const observed = readSmallestGap(input.children.map((child) => along(child.dom.box, input.layout.axis)))
  if (observed !== null && Math.abs(observed - wanted) <= lengthPx) return []
  const property = input.layout.axis === 'row' ? 'column-gap' : 'row-gap'
  const amounted = readAmounted({
    resolved: input.reading.resolver.resolve({
      value: {property, px: wanted},
      dialect: input.reading.dialect,
    }),
    target: input.target,
    property,
  })
  if ('escape' in amounted) return [amounted.escape]
  const gap: Gap = {
    kind: 'gap',
    target: input.target,
    amount: amounted.amount,
    axis: input.layout.wrap ? 'both' : input.layout.axis,
  }
  return [gap]
}

const readPad = (input: {
  readonly reading: HintReading
  readonly target: Ref
  readonly node: FomNode
  readonly dom: DomNode
  readonly layout: AutoLayout
  readonly children: readonly Placed[]
}): readonly Hint[] => {
  const wanted = input.layout.padding
  if (!symmetric(wanted)) return []
  const inner = hugs(input.children.map((child) => child.dom.box))
  const observed = inner === null ? null : readInsets(input.dom.box, inner)
  const agrees =
    observed !== null &&
    Math.abs(readBlock(observed) - readBlock(wanted)) <= lengthPx &&
    Math.abs(readInline(observed) - readInline(wanted)) <= lengthPx
  if (agrees) return []
  const resolve = (property: string, px: number) =>
    readAmounted({
      resolved: input.reading.resolver.resolve({value: {property, px}, dialect: input.reading.dialect}),
      target: input.target,
      property,
    })
  const block = resolve('padding-block', readBlock(wanted))
  const inline = resolve('padding-inline', readInline(wanted))
  if ('escape' in block || 'escape' in inline)
    return [...('escape' in block ? [block.escape] : []), ...('escape' in inline ? [inline.escape] : [])]
  const pad: Pad = {kind: 'pad', target: input.target, block: block.amount, inline: inline.amount}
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
  })
  if (resolved.tier !== 'intrinsic') return []
  const share = RelationSchema.safeParse(resolved.value)
  if (!share.success) return []
  const fill: Fill = {kind: 'fill', target: input.target, share: share.data, basis: 'content'}
  return [fill]
}

const readAlign = (input: {
  readonly target: Ref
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
  const align: Align = {kind: 'align', target: input.target, push: 'end'}
  return [align]
}

export const readHints = (reading: HintReading): readonly Hint[] => {
  const keys = keysOfTree(reading.design)
  const partnered = new Map(
    reading.mapping.edges.flatMap((edge) => {
      if (edge.kind !== 'fom-dom') return []
      const standing = reading.mapping.at(edge.left)
      if (standing === null || !PAIRED.includes(standing.state)) return []
      const dom = reading.page.byKey[edge.right.key]
      const node = reading.design.byKey[edge.left.key]
      if (dom === undefined || node === undefined) return []
      return [[edge.left.key, {node, dom, ref: edge.right}] as const]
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
  const held = readRegionKeys(reading.design, reading.region)
  return [...held].flatMap((key): readonly Hint[] => {
    const found = partnered.get(key)
    if (found === undefined) return []
    const {node, dom, ref: target} = found
    const layout = node.autoLayout
    const children = placedChildren(node)
    const container =
      layout === null
        ? []
        : [
            readFlow({target, layout}),
            ...readGap({reading, target, layout, children}),
            ...readPad({reading, target, node, dom, layout, children}),
          ]
    const owner = parents.get(key)
    const parent = owner === undefined ? null : place(owner)
    if (parent === null) return container
    return [
      ...container,
      ...readFill({reading, target, node, dom, parent}),
      ...readAlign({target, node, dom, parent, siblings: placedChildren(parent.node)}),
    ]
  })
}
