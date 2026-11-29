export * as ReflowTagsMachine from './reflow-tags-machine.js'
import {uniq} from 'es-toolkit'
import type {Box, DesignNode, ReflowTag} from '../model/design.js'
import {BoxMachine} from '../geometry/box-machine.js'
import type {Tolerances} from '../tolerances.js'

type Rules = Tolerances['reflow']

type Column = {readonly box: Box; readonly least: number}

export function tagReflow(root: DesignNode, rules: Rules): DesignNode {
  if (root.figma === undefined) return root
  return tag(root, rules)
}

function tag(node: DesignNode, rules: Rules): DesignNode {
  const children = node.children.map((child) => tag(child, rules))
  const reflow = readTag({...node, children}, rules)
  return {...node, children, ...(reflow === null ? {} : {reflow})}
}

function readTag(node: DesignNode, rules: Rules): ReflowTag | null {
  const all = kids(node)
  if (all.length < 2) return null
  if (scrolls(node, all, rules)) return {kind: 'scroll'}
  if (!row(node, all, rules)) return null
  const widths = all.map((kid) => boxIn(kid).w)
  const narrowest = Math.min(...widths)
  const sum = widths.reduce((total, width) => total + width, 0)
  const minChildWidth = Math.round(narrowest * rules.minChildShare)
  const breakpoint = rowMinimum(node, all, rules)
  if (sameComponent(all, rules) || (sameWidth(all, rules) && narrowest >= rules.wrapMinWidth))
    return {kind: 'wrap', minChildWidth, breakpoint}
  if (narrowest >= rules.stackMinWidth && sum > rules.stackMinSum && boxIn(node).w > rules.stackNodeWidth)
    return {kind: 'stack', minChildWidth, breakpoint}
  return null
}

function rowMinimum(node: DesignNode, all: readonly DesignNode[], rules: Rules): number {
  const columns = all
    .map((kid): Column => ({box: boxIn(kid), least: ownMinimum(kid, rules)}))
    .toSorted((a, b) => a.box.x - b.box.x)
    .reduce<Column[]>((found, column) => {
      const last = found.at(-1)
      if (last === undefined || column.box.x >= BoxMachine.right(last.box) - rules.edgePx) return [...found, column]
      const right = Math.max(BoxMachine.right(last.box), BoxMachine.right(column.box))
      return [
        ...found.slice(0, -1),
        {box: {...last.box, w: right - last.box.x}, least: Math.max(last.least, column.least)},
      ]
    }, [])
  const flowGap = node.layout?.direction === undefined ? undefined : node.layout.gap?.px
  const gaps =
    flowGap === undefined
      ? columns.reduce((total, {box}, index) => {
          const before = columns[index - 1]?.box
          return before === undefined ? total : total + Math.max(0, box.x - BoxMachine.right(before))
        }, 0)
      : flowGap * (columns.length - 1)
  const least = columns.reduce((total, column) => total + column.least, 0)
  return Math.round(
    least +
      gaps +
      padding(
        node,
        columns.map((column) => column.box),
      ),
  )
}

function ownMinimum(node: DesignNode, rules: Rules): number {
  const least = node.reflow?.minChildWidth
  if (least !== undefined) return least
  const all = kids(node)
  if (all.length === 0) return boxIn(node).w
  if (row(node, all, rules)) return rowMinimum(node, all, rules)
  return Math.max(...all.map((kid) => ownMinimum(kid, rules))) + padding(node, all.map(boxIn))
}

function padding(node: DesignNode, boxes: readonly Box[]): number {
  const flow = node.layout
  if (flow?.direction !== undefined && flow.padding !== undefined) return flow.padding.left + flow.padding.right
  const own = boxIn(node)
  const left = Math.min(...boxes.map((box) => box.x)) - own.x
  const right = BoxMachine.right(own) - Math.max(...boxes.map(BoxMachine.right))
  return Math.max(0, left) + Math.max(0, right)
}

function stackedDown(boxes: readonly Box[], edge: number): boolean {
  const sorted = boxes.toSorted((a, b) => a.y - b.y)
  return sorted.every((box, index) => {
    const before = sorted[index - 1]
    return before === undefined || box.y >= BoxMachine.bottom(before) - edge
  })
}

function scrolls(node: DesignNode, all: readonly DesignNode[], rules: Rules): boolean {
  if (all.length < rules.scrollMinKids || boxIn(node).w <= rules.scrollMinWidth) return false
  const rows = all.filter((kid) => {
    const inner = kids(kid)
    return (
      inner.length >= rules.scrollRowKids &&
      row(kid, inner, rules) &&
      boxIn(kid).w >= boxIn(node).w * rules.scrollRowSpan
    )
  })
  return rows.length >= rules.scrollMinKids && stackedDown(rows.map(boxIn), rules.edgePx)
}

function kids(node: DesignNode): DesignNode[] {
  return node.children.filter((child) => child.figma?.absolute !== true && boxIn(child).w > 0 && boxIn(child).h > 0)
}

function row(node: DesignNode, all: readonly DesignNode[], rules: Rules): boolean {
  const mode = node.figma?.mode
  if (mode === 'HORIZONTAL') return true
  if (mode === 'VERTICAL' || all.length < 2) return false
  const sorted = all.map(boxIn).toSorted((a, b) => a.x - b.x)
  return sorted.every((box, index) => {
    const before = sorted[index - 1]
    return before === undefined || box.x >= BoxMachine.right(before) - rules.edgePx
  })
}

function sameComponent(all: readonly DesignNode[], rules: Rules): boolean {
  return (
    all.length >= rules.wrapMinKids &&
    all.every((kid) => kid.figma?.type === 'INSTANCE') &&
    uniq(all.map((kid) => kid.figma?.name)).length === 1
  )
}

function sameWidth(all: readonly DesignNode[], rules: Rules): boolean {
  const widths = all.map((kid) => boxIn(kid).w)
  return all.length >= rules.wrapMinKids && Math.max(...widths) - Math.min(...widths) <= rules.edgePx
}

function boxIn(node: DesignNode): Box {
  return node.figma?.box ?? node.box
}
