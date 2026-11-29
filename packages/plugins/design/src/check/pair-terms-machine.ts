export * as PairTermsMachine from './pair-terms-machine.js'
import {groupBy, keyBy} from 'es-toolkit'
import type {Box, DesignNode} from '../model/design.js'
import {BoxMachine} from '../geometry/box-machine.js'
import {TextMachine} from '../geometry/text-machine.js'
import type {Tolerances} from '../tolerances.js'
import {walkIds, type Cssom, type IdNode} from './id-tree-machine.js'

export type Element = {
  readonly id: string
  readonly path: string
  readonly box: Box
  readonly text: string
  readonly kids: number
  readonly img: boolean
  readonly tag: string
  readonly classes: readonly string[]
  readonly cssom: Cssom | undefined
  readonly sole: Sole | undefined
  readonly wrapper: {readonly box: Box; readonly sole: Sole} | undefined
  readonly chain: readonly string[]
}

type Sole = {readonly box: Box; readonly cssom: Cssom | undefined}

const SKIPPED_TAGS = [
  'script',
  'style',
  'path',
  'g',
  'defs',
  'use',
  'lineargradient',
  'stop',
  'circle',
  'rect',
  'line',
  'polyline',
  'polygon',
  'clippath',
]
const LEAF_SHAPES = ['RECTANGLE', 'VECTOR', 'ELLIPSE']
const IMAGE_TAGS = ['img', 'svg']

export function readElements(root: IdNode): Element[] {
  const doms = walkIds(root).flatMap((site) => site.dom.map((dom, index) => ({dom, site, cssom: site.cssom[index]})))
  const tags: Readonly<Record<string, string>> = Object.fromEntries(
    doms.map(({dom, site}) => [dom.path, site.src.element]),
  )
  const plain = doms.flatMap(({dom, site, cssom}): Element[] => {
    const tag = site.src.element
    const chain = ancestorPaths(dom.path).filter((path) => tags[path] !== undefined)
    if (SKIPPED_TAGS.includes(tag) || chain.some((path) => tags[path] === 'svg')) return []
    return [
      {
        id: site.id,
        path: dom.path,
        box: dom.box,
        text: dom.text,
        kids: dom.kids,
        img: IMAGE_TAGS.includes(tag) || dom.drawn,
        tag,
        classes: site.src.classes,
        cssom,
        sole: undefined,
        wrapper: undefined,
        chain,
      },
    ]
  })
  const children = groupBy(plain, (element) => element.chain[0] ?? '')
  const parents = keyBy(plain, (element) => element.path)
  return plain.map((element) => {
    const [only, ...rest] = children[element.path] ?? []
    const parent = parents[element.chain[0] ?? '']
    const alone = (children[element.chain[0] ?? ''] ?? []).length === 1
    const own = {box: element.box, cssom: element.cssom}
    return {
      ...element,
      sole: rest.length === 0 && only !== undefined ? {box: only.box, cssom: only.cssom} : undefined,
      wrapper: alone && parent !== undefined ? {box: parent.box, sole: own} : undefined,
    }
  })
}

function ancestorPaths(path: string): string[] {
  const steps = path.split('/')
  return steps
    .slice(1, -1)
    .map((_unused, index) => steps.slice(0, index + 2).join('/'))
    .toReversed()
}

export function thickerThanLine(node: DesignNode, box: Box, element: Box, px: number): boolean {
  if (node.figma?.type !== 'LINE') return false
  const across = box.w > box.h ? element.h - box.h : element.w - box.w
  return across > px
}

export function blankFrame(node: DesignNode): boolean {
  const {fills, strokes, effects} = node.figma?.fields ?? {}
  const listed = (value: readonly unknown[] | undefined) => value !== undefined && value.length > 0
  return node.kind.type === 'box' && node.children.length > 0 && ![fills, strokes, effects].some(listed)
}

export function pastBothEnds(box: Box, element: Box, px: number): boolean {
  const past = (start: number, size: number, outer: number, outerSize: number) =>
    outer < start - px && outer + outerSize > start + size + px
  return past(box.x, box.w, element.x, element.w) || past(box.y, box.h, element.y, element.h)
}

export function textual(node: DesignNode, element: Element, rules: Tolerances): number {
  const weights = rules.figmaPair
  if (node.kind.type === 'text') {
    const shown = TextMachine.normalize(element.text)
    const similarity = TextMachine.dice(TextMachine.normalize(node.kind.text), shown)
    return weights.textWeight * similarity - (shown === '' ? weights.textlessPenalty : 0)
  }
  return LEAF_SHAPES.includes(node.figma?.type ?? '') && element.kids === 0 ? weights.leafShapeBonus : 0
}

export function holdsText(node: DesignNode): boolean {
  const drawn = node.children.filter((child) => child.implied !== true)
  return drawn.length > 1 && drawn.some((child) => child.kind.type === 'text')
}

export function kindFit(node: DesignNode, element: Element, rules: Tolerances): number {
  const fit = (yes: boolean) => (yes ? rules.figmaPair.elementKindWeight : -rules.figmaPair.elementKindWeight)
  if (node.kind.type === 'text') return fit(element.text !== '')
  if (pictured(node)) return fit(element.img || (element.kids === 0 && element.text === ''))
  if (node.children.some((child) => child.implied !== true)) return fit(element.kids > 0 || element.text !== '')
  return 0
}

export function pictured(node: DesignNode): boolean {
  return node.kind.type === 'image' || (node.figma?.fields.image === true && node.children.length === 0)
}

export function namedAs(node: DesignNode, element: Element): number {
  const name = TextMachine.normalize(node.figma?.name ?? '')
  const typed = TextMachine.normalize(node.figma?.type ?? '')
  if (node.kind.type === 'text' || name.split(' ')[0] === typed) return 0
  const tokens = [element.tag, ...element.classes.flatMap((hint) => [hint, ...TextMachine.normalize(hint).split(' ')])]
  return Math.max(0, ...tokens.map((token) => TextMachine.dice(name, TextMachine.normalize(token))))
}

export function readingOrder(a: Box, b: Box): number {
  const shared = BoxMachine.sharedSpan(a, b, 'y')
  return shared >= Math.min(a.h, b.h) / 2 ? a.x - b.x : a.y - b.y
}

export function solidFill(node: DesignNode): string | null {
  const fills = node.figma?.fields.fills ?? []
  const fill = fills[0]
  if (fills.length !== 1 || fill?.type !== 'solid' || fill.color === undefined) return null
  return fill.color.toLowerCase()
}

export function paints(element: Element | undefined, node: DesignNode): boolean {
  const fill = solidFill(node)
  const background = element?.cssom?.background.toLowerCase() ?? ''
  return fill !== null && background.length === 7 && background === fill
}

export function holdsChildren(node: DesignNode, box: Box): boolean {
  return node.children.every((child) => BoxMachine.containsPoint(box, BoxMachine.center(designBox(child))))
}

export function designBox(node: DesignNode): Box {
  const box = node.figma?.box ?? node.box
  if (node.figma?.type !== 'LINE') return box
  const weight = node.figma.fields.strokeWeight ?? 1
  const flat = box.h < weight
  const upright = box.w < weight
  return {
    x: upright ? box.x + box.w / 2 - weight / 2 : box.x,
    y: flat ? box.y + box.h / 2 - weight / 2 : box.y,
    w: upright ? weight : box.w,
    h: flat ? weight : box.h,
  }
}

export function sameEdges(a: Box, b: Box, px: number): boolean {
  return (
    Math.abs(a.x - b.x) <= px && Math.abs(a.y - b.y) <= px && Math.abs(a.w - b.w) <= px && Math.abs(a.h - b.h) <= px
  )
}

export function layoutVote(node: DesignNode, element: Element, rules: Tolerances): number {
  const weight = rules.figmaPair.layoutRoleWeight
  const {cssom} = element
  if (cssom === undefined) return 0
  const mode = node.figma?.mode ?? null
  if (mode === 'HORIZONTAL' || mode === 'VERTICAL') return flowVote(node, element, cssom, mode === 'HORIZONTAL', rules)
  if (node.kind.type !== 'text') return 0
  return laidOut(cssom) && element.kids > 0 ? -weight : weight
}

function flowVote(node: DesignNode, element: Element, cssom: Cssom, horizontal: boolean, rules: Tolerances): number {
  const weight = rules.figmaPair.layoutRoleWeight
  if (element.wrapper !== undefined && paddedFlow(node, element.wrapper, rules) !== null) return 0
  if (node.children.length < 2 || node.children.some((child) => child.implied === true)) return 0
  const row = flowRow(cssom) ?? (laidOut(cssom) ? null : paddedFlow(node, element, rules))
  if (row === null) return 0
  return row === horizontal ? weight : -weight
}

function laidOut(cssom: Cssom): boolean {
  return cssom.display.includes('flex') || cssom.display.includes('grid')
}

function flowRow(cssom: Cssom): boolean | null {
  const flex = cssom.display.includes('flex')
  if (!flex && (cssom.columns ?? 0) < 2) return null
  return flex ? cssom.flexDirection.startsWith('row') : true
}

function paddedFlow(
  node: DesignNode,
  element: {readonly box: Box; readonly sole: Sole | undefined},
  rules: Tolerances,
) {
  const {sole, box} = element
  const pad = node.figma?.fields.layout?.pad
  if (sole === undefined || sole.cssom === undefined || pad === undefined) return null
  const inner = sole.box
  const inset = [
    inner.y - box.y,
    BoxMachine.right(box) - BoxMachine.right(inner),
    BoxMachine.bottom(box) - BoxMachine.bottom(inner),
    inner.x - box.x,
  ]
  const px = rules.geometryPx
  const atPad = inset.map((side, index) => Math.abs(side - (pad[index] ?? 0)) <= px)
  const fits =
    inset.some((side, index) => side > px && atPad[index] === true) &&
    inset.every((side, index) => atPad[index] === true || Math.abs(side) <= px)
  return fits ? flowRow(sole.cssom) : null
}
