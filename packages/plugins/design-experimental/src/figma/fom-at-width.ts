import {z} from 'zod'
import type {Axis, Insets, InsetSide, Padding, Size} from '../model/geometry.js'
import type {AutoLayout, FomGrowth, FomNode} from '../model/nodes.js'
import {keepUnread, type Tree, type Unread, type UnreadFact} from '../model/tree.js'

export const UnevaluableSchema = z.strictObject({key: z.string().min(1), reason: z.string().min(1)})

export type Unevaluable = z.infer<typeof UnevaluableSchema>

export type FomAtWidth = {
  readonly tree: Tree<FomNode>
  readonly width: number
  readonly unevaluable: readonly Unevaluable[]
}

type Dimension = 'w' | 'h'

type Assigned = {readonly w: number | null; readonly h: number | null}

type Arrangement = {readonly axis: Axis; readonly wrap: boolean; readonly overflows: boolean}

type Sized = {readonly source: FomNode; readonly placed: FomNode}

type Found = {readonly reasons: Unevaluable[]; readonly growthUnread: Unread | null}

const NONE = 0
const ONE = 1
const HALVES = 2

const UNREAD_HOLDS_NOTHING_OPEN = 0

const readLaidOutPad = (padding: Padding | null): Insets => ({
  top: padding?.top ?? UNREAD_HOLDS_NOTHING_OPEN,
  right: padding?.right ?? UNREAD_HOLDS_NOTHING_OPEN,
  bottom: padding?.bottom ?? UNREAD_HOLDS_NOTHING_OPEN,
  left: padding?.left ?? UNREAD_HOLDS_NOTHING_OPEN,
})

const MAIN: Readonly<Record<Axis, Dimension>> = {row: 'w', column: 'h'}
const CROSS: Readonly<Record<Axis, Dimension>> = {row: 'h', column: 'w'}
const GROWTH: Readonly<Record<Dimension, 'h' | 'v'>> = {w: 'h', h: 'v'}
const LEADING: Readonly<Record<Dimension, InsetSide>> = {w: 'left', h: 'top'}
const TRAILING: Readonly<Record<Dimension, InsetSide>> = {w: 'right', h: 'bottom'}

const growthOn = (node: FomNode, dim: Dimension): FomGrowth | null => node.sizing?.[GROWTH[dim]] ?? null

const padAlong = (pad: Insets, dim: Dimension): number => pad[LEADING[dim]] + pad[TRAILING[dim]]

const along = (main: number, cross: number, axis: Axis): Size =>
  axis === 'row' ? {w: main, h: cross} : {w: cross, h: main}

const pointAlong = (main: number, cross: number, axis: Axis): {readonly x: number; readonly y: number} =>
  axis === 'row' ? {x: main, y: cross} : {x: cross, y: main}

const assignedAlong = (main: number | null, cross: number | null, axis: Axis): Assigned =>
  axis === 'row' ? {w: main, h: cross} : {w: cross, h: main}

const translate = (node: FomNode, dx: number, dy: number): FomNode =>
  dx === NONE && dy === NONE
    ? node
    : {
        ...node,
        box: {...node.box, x: node.box.x + dx, y: node.box.y + dy},
        children: node.children.map((child) => translate(child, dx, dy)),
      }

const A_BOX_THIS_EVALUATION_COMPUTED_CARRIES_NO_RENDER_BOX = null

const keepDrawn = (node: FomNode, size: Size): FomNode => ({
  ...node,
  box: {x: NONE, y: NONE, w: size.w, h: size.h},
  ink: A_BOX_THIS_EVALUATION_COMPUTED_CARRIES_NO_RENDER_BOX,
  children: node.children.map((child) =>
    translate(keepDrawn(child, {w: child.box.w, h: child.box.h}), child.box.x - node.box.x, child.box.y - node.box.y),
  ),
})

const narrowerThanStated = (node: FomNode, minChildWidth: number, inner: number): boolean =>
  node.children.length > NONE && node.children.length * minChildWidth > inner

const statedArrangement = (node: FomNode, layout: AutoLayout, inner: number | null): Arrangement => {
  const drawn: Arrangement = {axis: layout.axis, wrap: layout.wrap, overflows: false}
  const reflow = node.reflow
  if (reflow === null || reflow.minChildWidth === null || inner === null) return drawn
  if (!narrowerThanStated(node, reflow.minChildWidth, inner)) return drawn
  if (reflow.kind === 'stack') return {axis: 'column', wrap: false, overflows: false}
  if (reflow.kind === 'wrap') return {axis: layout.axis, wrap: true, overflows: false}
  return {axis: layout.axis, wrap: false, overflows: true}
}

const wrapLines = (
  sizes: readonly Sized[],
  gap: number,
  inner: number,
  main: Dimension,
): readonly (readonly Sized[])[] => {
  const lines: Sized[][] = []
  let line: Sized[] = []
  let extent = NONE
  for (const sized of sizes) {
    const size = sized.placed.box[main]
    const next = line.length === NONE ? size : extent + gap + size
    if (line.length > NONE && next > inner) {
      lines.push(line)
      line = [sized]
      extent = size
    } else {
      line.push(sized)
      extent = next
    }
  }
  if (line.length > NONE) lines.push(line)
  return lines
}

const shareOut = (remainder: number, count: number): readonly number[] => {
  const each = Math.floor(remainder / count)
  const over = remainder - each * count
  return Array.from({length: count}, (_, index) => each + (index < over ? ONE : NONE))
}

const lineExtent = (line: readonly Sized[], gap: number, main: Dimension): number =>
  line.reduce((extent, sized) => extent + sized.placed.box[main], NONE) + gap * Math.max(line.length - ONE, NONE)

const crossExtent = (line: readonly Sized[], cross: Dimension): number =>
  line.reduce((widest, sized) => Math.max(widest, sized.placed.box[cross]), NONE)

const offsetFor = (justify: AutoLayout['justify'], slack: number): number => {
  if (justify === 'center') return slack / HALVES
  if (justify === 'end') return slack
  return NONE
}

const crossOffsetFor = (align: AutoLayout['align'], room: number): number => {
  if (align === 'center') return room / HALVES
  if (align === 'end') return room
  return NONE
}

const statesNoGrowth = (node: FomNode): boolean =>
  node.sizing === null || (node.sizing.h === null && node.sizing.v === null)

const GROWTH_FACT: UnreadFact = 'sizing'

const INK_FACTS: readonly UnreadFact[] = ['ink']

const EVALUATED_DESIGN_SOURCE = 'the width evaluator'

const EVALUATED_CALL = 'evaluateFomAtWidth'

const NO_RENDER_BOX_IS_EVALUATED =
  'this tree is a layout computed at a width, not one Figma drew, so the box every node carries here is the box the evaluation assigned it and no design source states what ink a node would cover once laid out there: the extent a node of this tree would export at is unknown rather than equal to the box beside it'

const evaluatedInk: Unread = {
  facts: [...INK_FACTS],
  how: 'uncarried',
  designSource: EVALUATED_DESIGN_SOURCE,
  call: EVALUATED_CALL,
  reason: NO_RENDER_BOX_IS_EVALUATED,
}

const growthUnreadBy = (tree: Tree<FomNode>): Unread | null =>
  tree.unread?.find((one) => one.facts.includes(GROWTH_FACT)) ?? null

const sayNoSizing = (node: FomNode, unread: Unread | null): Unevaluable => ({
  key: node.key,
  reason:
    unread === null
      ? `${node.name} states no sizing, so it keeps the ${node.box.w}x${node.box.h} it was drawn with`
      : `the growth of ${node.name} is ${unread.how} by ${unread.designSource} at ${unread.call}, so whether it states one is unread rather than none, and it keeps the ${node.box.w}x${node.box.h} it was drawn with`,
})

const sayNoAutoLayout = (node: FomNode): Unevaluable => ({
  key: node.key,
  reason: `${node.name} states no auto-layout, so its ${node.children.length} children keep the geometry they were drawn with`,
})

const sayNoReflowWidth = (node: FomNode): Unevaluable => ({
  key: node.key,
  reason: `${node.name} states ${node.reflow?.kind ?? 'a reflow'} without the width it holds from, so no width places the change`,
})

const sayReflowWithoutLayout = (node: FomNode): Unevaluable => ({
  key: node.key,
  reason: `${node.name} states ${node.reflow?.kind ?? 'a reflow'} but no auto-layout to arrange its children with`,
})

const sayTextUnreflowed = (node: FomNode, width: number): Unevaluable => ({
  key: node.key,
  reason: `${node.name} is text laid out at ${width}px instead of the ${node.box.w}px it was drawn at and states no reflow, so it keeps the ${node.box.h}px height it was drawn with`,
})

const growFills = (input: {
  readonly line: readonly Sized[]
  readonly axis: Axis
  readonly inner: number | null
  readonly innerCross: number | null
  readonly gap: number
  readonly align: AutoLayout['align']
  readonly found: Found
}): readonly Sized[] => {
  const main = MAIN[input.axis]
  const cross = CROSS[input.axis]
  const fills = input.line.filter((sized) => growthOn(sized.source, main) === 'fill')
  if (input.inner === null || fills.length === NONE) return input.line
  const held = input.line
    .filter((sized) => growthOn(sized.source, main) !== 'fill')
    .reduce((taken, sized) => taken + sized.placed.box[main], NONE)
  const gaps = input.gap * Math.max(input.line.length - ONE, NONE)
  const remainder = Math.max(input.inner - held - gaps, NONE)
  const shares = shareOut(remainder, fills.length)
  const byKey = new Map(fills.map((sized, index) => [sized.source.key, shares[index] ?? NONE]))
  return input.line.map((sized) => {
    const share = byKey.get(sized.source.key)
    if (share === undefined) return sized
    const crossRoom =
      input.innerCross !== null && (growthOn(sized.source, cross) === 'fill' || input.align === 'stretch')
        ? input.innerCross
        : null
    return {
      source: sized.source,
      placed: evaluate(sized.source, assignedAlong(share, crossRoom, input.axis), true, input.found),
    }
  })
}

const placeLines = (input: {
  readonly lines: readonly (readonly Sized[])[]
  readonly axis: Axis
  readonly pad: Insets
  readonly gap: number
  readonly inner: number | null
  readonly innerCross: number | null
  readonly justify: AutoLayout['justify']
  readonly align: AutoLayout['align']
}): readonly FomNode[] => {
  const main = MAIN[input.axis]
  const cross = CROSS[input.axis]
  const placed: FomNode[] = []
  const single = input.lines.length === ONE
  let crossAt = input.pad[LEADING[cross]]
  for (const line of input.lines) {
    const extent = lineExtent(line, input.gap, main)
    const slack = Math.max((input.inner ?? extent) - extent, NONE)
    const spread = input.justify === 'between' && line.length > ONE ? slack / (line.length - ONE) : NONE
    const widest = single ? Math.max(input.innerCross ?? NONE, crossExtent(line, cross)) : crossExtent(line, cross)
    let mainAt = input.pad[LEADING[main]] + offsetFor(input.justify, slack)
    for (const sized of line) {
      const room = widest - sized.placed.box[cross]
      const at = pointAlong(Math.round(mainAt), Math.round(crossAt + crossOffsetFor(input.align, room)), input.axis)
      placed.push(translate(sized.placed, at.x, at.y))
      mainAt += sized.placed.box[main] + input.gap + spread
    }
    crossAt += widest + input.gap
  }
  return placed
}

const evaluateLaidOut = (input: {
  readonly node: FomNode
  readonly layout: AutoLayout
  readonly assigned: Assigned
  readonly found: Found
}): FomNode => {
  const {node, layout, assigned, found} = input
  const pad = readLaidOutPad(layout.padding)
  const gap = layout.gap ?? NONE
  const width = assigned.w ?? (growthOn(node, 'w') === 'hug' ? null : node.box.w)
  const height = assigned.h ?? (growthOn(node, 'h') === 'hug' ? null : node.box.h)
  const room = {
    w: width === null ? null : width - padAlong(pad, 'w'),
    h: height === null ? null : height - padAlong(pad, 'h'),
  }
  const arrangement = statedArrangement(node, layout, room.w)
  const axis = arrangement.axis
  const main = MAIN[axis]
  const cross = CROSS[axis]
  const innerCross = room[cross]
  const innerMain = arrangement.overflows ? null : room[main]
  const sizes = node.children.map((child): Sized => {
    const crossRoom =
      innerCross !== null && (growthOn(child, cross) === 'fill' || layout.align === 'stretch') ? innerCross : null
    return {source: child, placed: evaluate(child, assignedAlong(null, crossRoom, axis), true, found)}
  })
  const lines = arrangement.wrap && innerMain !== null ? wrapLines(sizes, gap, innerMain, main) : [sizes]
  const grown = lines.map((line) =>
    growFills({line, axis, inner: innerMain, innerCross, gap, align: layout.align, found}),
  )
  const contentMain = grown.reduce((widest, line) => Math.max(widest, lineExtent(line, gap, main)), NONE)
  const contentCross =
    grown.reduce((total, line) => total + crossExtent(line, cross), NONE) + gap * Math.max(grown.length - ONE, NONE)
  const size = along(
    (room[main] ?? contentMain) + padAlong(pad, main),
    (room[cross] ?? contentCross) + padAlong(pad, cross),
    axis,
  )
  const children = placeLines({
    lines: grown,
    axis,
    pad,
    gap,
    inner: room[main],
    innerCross,
    justify: layout.justify,
    align: layout.align,
  })
  return {
    ...node,
    box: {x: NONE, y: NONE, w: size.w, h: size.h},
    ink: A_BOX_THIS_EVALUATION_COMPUTED_CARRIES_NO_RENDER_BOX,
    children,
  }
}

const evaluate = (node: FomNode, assigned: Assigned, laidOut: boolean, found: Found): FomNode => {
  if (laidOut && statesNoGrowth(node)) found.reasons.push(sayNoSizing(node, found.growthUnread))
  if (node.reflow !== null && node.reflow.minChildWidth === null) found.reasons.push(sayNoReflowWidth(node))
  const layout = node.autoLayout
  if (layout !== null) return evaluateLaidOut({node, layout, assigned, found})
  const size = {w: assigned.w ?? node.box.w, h: assigned.h ?? node.box.h}
  if (node.children.length > NONE) found.reasons.push(sayNoAutoLayout(node))
  if (node.reflow !== null) found.reasons.push(sayReflowWithoutLayout(node))
  if (node.kind === 'text' && node.reflow === null && size.w !== node.box.w)
    found.reasons.push(sayTextUnreflowed(node, size.w))
  return keepDrawn(node, size)
}

const indexed = (node: FomNode, byKey: Map<string, FomNode>): void => {
  byKey.set(node.key, node)
  for (const child of node.children) indexed(child, byKey)
}

const firstReasons = (found: readonly Unevaluable[]): readonly Unevaluable[] => {
  const kept = new Map<string, Unevaluable>()
  for (const one of found) if (!kept.has(`${one.key}:${one.reason}`)) kept.set(`${one.key}:${one.reason}`, one)
  return [...kept.values()]
}

export const evaluateFomAtWidth = (input: {readonly tree: Tree<FomNode>; readonly width: number}): FomAtWidth => {
  const found: Found = {reasons: [], growthUnread: growthUnreadBy(input.tree)}
  const laid = evaluate(input.tree.root, {w: input.width, h: null}, false, found)
  const root = translate(laid, input.tree.root.box.x, input.tree.root.box.y)
  const placed = new Map<string, FomNode>()
  indexed(root, placed)
  const byKey = Object.fromEntries(
    Object.entries(input.tree.byKey).map(([key, node]): [string, FomNode] => [key, placed.get(node.key) ?? node]),
  )
  return {
    tree: keepUnread({...input.tree, root, byKey}, [evaluatedInk]),
    width: input.width,
    unevaluable: firstReasons(found.reasons),
  }
}
