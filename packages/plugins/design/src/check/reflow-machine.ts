export * as ReflowMachine from './reflow-machine.js'
import type {Box, DesignNode, ReflowTag} from '../model/design.js'
import type {ReflowTagVerdict, ReflowWidth, Row} from '../model/check.js'
import type {Live} from '../model/live.js'
import {walkTree} from '../model/tree-machine.js'
import {BoxMachine} from '../geometry/box-machine.js'
import type {Tolerances} from '../tolerances.js'
import type {IdReads} from './id-tree-machine.js'

type Placed = {readonly element: Live; readonly clipped: boolean}

export type ReflowAt = {readonly reflow: ReflowWidth; readonly rows: readonly Row[]}

function head(node: DesignNode, reads: IdReads) {
  const named = reads.named(node.id)
  return {
    node: node.id,
    id: named.id ?? node.id,
    name: node.figma?.name ?? '',
    selector: named.selector,
    source: named.source,
    confidence: named.confidence ?? 0,
    margin: named.margin ?? 0,
    kind: node.gate?.kind ?? node.kind.type,
  }
}

export function reflowAt(input: {
  readonly root: DesignNode
  readonly reads: IdReads
  readonly width: number
  readonly overflowX: boolean
  readonly rules: Tolerances
}): ReflowAt {
  const {root, reads, width, overflowX, rules} = input
  const tagged = walkTree(root).flatMap(({node}) => (node.reflow === undefined ? [] : [{tag: node.reflow, node}]))
  const page = reads.of(root.id)[0]
  if (page === undefined) {
    const reflow: ReflowWidth = {
      width,
      rootHeight: 0,
      sticksOut: [],
      overflowX,
      overlaps: [],
      tags: tagged.map(({tag, node}) => ({...tag, node: node.id, ok: null, why: 'no element'})),
    }
    return {reflow, rows: failures(root, reads, reflow, [])}
  }
  const inside = page.children
    .flatMap((child) => walkPlaced({element: child, clipped: false}))
    .filter(({element}) => reads.readNode(element) !== null)
  const reflow: ReflowWidth = {
    width,
    rootHeight: Math.round(page.bounds.h),
    sticksOut: inside.flatMap(({element, clipped}) => {
      const node = reads.readNode(element)
      return node !== null && !clipped && runsOut(element.bounds, page.bounds, rules.reflow.edgePx) ? [node] : []
    }),
    overflowX,
    overlaps: inside.flatMap(({element}) => overlapsUnder(element, reads, rules)),
    tags: tagged.map(({tag, node}) => verdict(tag, node.id, reads.of(node.id)[0], rules)),
  }
  const twoWayRows = tagged.flatMap(({tag, node}) => twoWay(tag, node, width, reads.of(node.id)[0], reads, rules))
  return {reflow, rows: failures(root, reads, reflow, twoWayRows)}
}

function walkPlaced(step: Placed): Placed[] {
  const clips = step.clipped || step.element.styles.overflowX !== 'visible'
  return [step, ...step.element.children.flatMap((child) => walkPlaced({element: child, clipped: clips}))]
}

function runsOut(box: Box, page: Box, edge: number): boolean {
  return box.w > 0 && (BoxMachine.right(box) > BoxMachine.right(page) + edge || box.x < page.x - edge)
}

function overlapsUnder(element: Live, reads: IdReads, rules: Tolerances): Array<readonly [string, string]> {
  const kids = element.children.flatMap((kid) => {
    const node = reads.readNode(kid)
    return node === null || kid.styles.position === 'absolute' ? [] : [{node, box: kid.bounds}]
  })
  return kids.flatMap((a, index) =>
    kids
      .slice(index + 1)
      .flatMap((c) => (covers(a.box, c.box, rules.reflow.coverPx) ? [[a.node, c.node] as const] : [])),
  )
}

function flowBoxes(element: Live): Box[] {
  return element.children
    .filter((kid) => kid.styles.position !== 'absolute' && kid.bounds.w > 0)
    .map((kid) => kid.bounds)
}

function verdict(tag: ReflowTag, node: string, element: Live | undefined, rules: Tolerances): ReflowTagVerdict {
  const base = {...tag, node}
  if (element === undefined) return {...base, ok: null, why: 'no element'}
  if (tag.kind === 'scroll') {
    const ok = !element.scrolls || element.styles.overflowX !== 'visible'
    return {...base, ok, why: ok ? '' : 'content runs out of the node and it does not scroll'}
  }
  const {edgePx, linePx} = rules.reflow
  const boxes = flowBoxes(element)
  const box = element.bounds
  const outside = boxes.filter(
    (each) => BoxMachine.right(each) > BoxMachine.right(box) + edgePx || each.x < box.x - edgePx,
  ).length
  const lines = new Set(boxes.map((each) => Math.round(each.y / linePx))).size
  const least = tag.minChildWidth
  const tooNarrow = least === undefined ? 0 : boxes.filter((each) => each.w < least - 1).length
  const flowed = tag.kind === 'stack' ? stacked(boxes, edgePx) : lines > 1
  const ok = outside === 0 && (tooNarrow === 0 || flowed)
  if (ok) return {...base, ok, why: ''}
  const how = tag.kind === 'stack' ? 'stacked' : 'wrapped'
  const why =
    outside > 0 ? `${outside} children outside the node` : `${tooNarrow} children narrower than ${least} and not ${how}`
  return {...base, ok, why}
}

function twoWay(
  tag: ReflowTag,
  node: DesignNode,
  width: number,
  element: Live | undefined,
  reads: IdReads,
  rules: Tolerances,
): Row[] {
  const {breakpoint} = tag
  if (element === undefined || breakpoint === undefined || tag.kind === 'scroll') return []
  const edge = rules.reflow.edgePx
  const boxes = flowBoxes(element)
  const first = boxes[0]
  if (first === undefined || boxes.length < 2) return []
  const oneLine = boxes.every(
    (each) => each.y < BoxMachine.bottom(first) - edge && BoxMachine.bottom(each) > first.y + edge,
  )
  const wide = Math.round(element.bounds.w)
  if (Math.abs(wide - breakpoint) <= rules.geometryPx) return []
  const base = head(node, reads)
  const lead = `${base.kind} ${base.name} [${node.id}] at ${width} wide`
  const row = (text: string): Row[] => [{...base, text, magnitude: 'reflow', width}]
  if (wide >= breakpoint)
    return oneLine
      ? []
      : row(
          `${lead}: stacked too early; it is ${wide}px wide, at or above its breakpoint ${breakpoint}px, so its children stay on one line`,
        )
  const flowed = tag.kind === 'stack' ? stacked(boxes, edge) : !oneLine
  if (flowed) return []
  const how = tag.kind === 'stack' ? 'are not one under another' : 'stay on one line'
  return row(
    `${lead}: did not ${tag.kind}; it is ${wide}px wide, under its breakpoint ${breakpoint}px, and its children ${how}`,
  )
}

function failures(root: DesignNode, reads: IdReads, reflow: ReflowWidth, twoWayRows: readonly Row[]): Row[] {
  const twoWayNodes = twoWayRows.map((row) => row.node)
  const boxes = Object.fromEntries(walkTree(root).map(({node}) => [node.id, node.figma?.box ?? node.box]))
  const drawnTogether = (a: string, b: string) => {
    const one = boxes[a]
    const two = boxes[b]
    return one !== undefined && two !== undefined && BoxMachine.intersects(one, two)
  }
  const failed = walkTree(root).flatMap(({node}) => {
    const says = [
      ...(reflow.sticksOut.includes(node.id) ? ['sticks out of the page; keep it inside the page width'] : []),
      ...(node === root && reflow.overflowX ? ['the page scrolls sideways; nothing may be wider than the page'] : []),
      ...reflow.overlaps.flatMap(([a, b]) =>
        a === node.id && !drawnTogether(a, b) ? [`covers its sibling [${b}], which the design does not`] : [],
      ),
      ...reflow.tags
        .filter((tag) => tag.node === node.id && tag.ok === false && !twoWayNodes.includes(tag.node))
        .map((tag) => `does not ${tag.kind} as tagged: ${tag.why}`),
    ]
    const base = head(node, reads)
    return says.map((said): Row => ({
      ...base,
      text: `${base.kind} ${base.name} [${node.id}] at ${reflow.width} wide: ${said}`,
      magnitude: 'reflow',
      width: reflow.width,
    }))
  })
  return [...twoWayRows, ...failed]
}

function covers(a: Box, b: Box, px: number): boolean {
  const shared = BoxMachine.intersection(a, b)
  return shared.w > px && shared.h > px && a.w > 0 && b.w > 0
}

function stacked(boxes: readonly Box[], edge: number): boolean {
  return boxes.every((each, index) => {
    const before = boxes[index - 1]
    return before === undefined || each.y >= BoxMachine.bottom(before) - edge
  })
}
