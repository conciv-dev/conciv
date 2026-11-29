export * as LayoutMachine from './layout-machine.js'
import {median} from 'es-toolkit'
import type {Align, Box, ChildSize, DesignNode, Direction, Gap, NodeLayout, Run, Sides} from '../model/design.js'
import {BoxMachine, type Axis} from '../geometry/box-machine.js'
import {walkTree} from '../model/tree-machine.js'

type Placed = {readonly node: DesignNode; readonly box: Box; readonly glyph: Box | null}

type Line = readonly Placed[]

export function inferLayout(node: DesignNode, tolerance: number): DesignNode {
  const arranged = node.children.length === 0 || node.layout?.direction !== undefined ? node : arrange(node, tolerance)
  return {...arranged, children: arranged.children.map((child) => inferLayout(child, tolerance))}
}

function arrange(node: DesignNode, tolerance: number): DesignNode {
  const near = (a: number, b: number) => Math.abs(a - b) <= tolerance
  const lines = linesFrom(node.children.map(placed), near, tolerance)
  const ordered = lines.flat()
  const direction = readDirection(lines, near, tolerance)
  const padding = paddingAround(node.box, BoxMachine.union(ordered.map((child) => child.box)))
  const width = node.box.w - padding.left - padding.right
  const rows = direction === 'row' || direction === 'grid' ? lines : []
  const runLines = direction === 'column' || direction === 'stack' ? lines.filter((line) => line.length > 1) : []
  const filled = [...rows, ...runLines]
    .filter((line) => fills(line, width, near))
    .flat()
    .map((child) => child.node.id)
  const runs = runLines.map((line): Run => ({
    direction: 'row',
    children: line.map((child) => child.node.id),
    gap: summary(
      gapsAlong(
        line.map((child) => child.box),
        'x',
      ),
      near,
    ),
    align:
      crossAlignment(
        line.map((child) => child.box),
        'y',
        near,
      ) ?? 'start',
    wrap: false,
  }))
  const layout: NodeLayout = {
    direction,
    gap: readGap(direction, lines, near, tolerance),
    align: readAlign(direction, lines, node.box, near),
    wrap: direction === 'row' && lines.length > 1,
    padding,
    runs,
    ...(node.layout?.size === undefined ? {} : {size: node.layout.size}),
    ...(node.layout?.index === undefined ? {} : {index: node.layout.index}),
  }
  const seats = ordered.map((child, position) => ({
    id: child.node.id,
    index: position + 1,
    size: readSize(child, filled, near),
  }))
  return {
    ...node,
    layout,
    children: node.children.map((child) => {
      const seat = seats.find((each) => each.id === child.id)
      return seat === undefined ? child : {...child, layout: {...child.layout, index: seat.index, size: seat.size}}
    }),
  }
}

function placed(node: DesignNode): Placed {
  const texts = walkTree(node).flatMap((visit) =>
    visit.depth > 0 && visit.node.kind.type === 'text' ? [visit.node.box] : [],
  )
  return {node, box: node.box, glyph: texts.length === 0 ? null : BoxMachine.union(texts)}
}

function linesFrom(children: readonly Placed[], near: Near, tolerance: number): Line[] {
  const sorted = children.toSorted((a, b) => a.box.y - b.box.y || a.box.x - b.box.x)
  const lines = sorted.reduce<Line[]>((found, child) => {
    const at = found.findIndex((line) => line.every((member) => rowAligned(member.box, child.box, near, tolerance)))
    if (at === -1) return [...found, [child]]
    return found.map((line, index) => (index === at ? [...line, child] : line))
  }, [])
  return lines.map((line) => line.toSorted((a, b) => a.box.x - b.box.x))
}

type Near = (a: number, b: number) => boolean

function rowAligned(a: Box, b: Box, near: Near, tolerance: number): boolean {
  if (BoxMachine.sharedSpan(a, b, 'y') <= 0 || BoxMachine.sharedSpan(a, b, 'x') > tolerance) return false
  return crossAlignment([a, b], 'y', near) !== null
}

function crossAlignment(boxes: readonly Box[], axis: Axis, near: Near): Align | null {
  const whole = BoxMachine.union(boxes)
  const agree = (read: (box: Box) => number) => boxes.every((box) => near(read(box), read(whole)))
  if (agree((box) => BoxMachine.extent(box, axis))) return 'stretch'
  if (agree((box) => BoxMachine.start(box, axis))) return 'start'
  if (agree((box) => BoxMachine.start(box, axis) + BoxMachine.extent(box, axis) / 2)) return 'center'
  if (agree((box) => BoxMachine.end(box, axis))) return 'end'
  return null
}

function lineBox(line: Line): Box {
  return BoxMachine.union(line.map((child) => child.box))
}

function readDirection(lines: readonly Line[], near: Near, tolerance: number): Direction {
  const first = lines[0] ?? []
  if (lines.flat().length === 1) return 'stack'
  if (lines.length === 1) return 'row'
  if (!stacked(lines, tolerance)) return 'stack'
  if (lattice(lines, near)) return lines.every((line) => line.length === first.length) ? 'grid' : 'row'
  return crossAlignment(lines.map(lineBox), 'x', near) === null ? 'stack' : 'column'
}

function stacked(lines: readonly Line[], tolerance: number): boolean {
  const unions = lines.map(lineBox)
  return unions.every((box, index) => {
    const previous = unions[index - 1]
    return previous === undefined || box.y >= BoxMachine.bottom(previous) - tolerance
  })
}

function lattice(lines: readonly Line[], near: Near): boolean {
  const [first = [], ...rest] = lines
  if (first.length < 2 || rest.length === 0) return false
  const full = rest.slice(0, -1).every((line) => line.length === first.length)
  const last = rest.at(-1) ?? []
  if (!full || last.length > first.length) return false
  return rest.every((line) =>
    line.every((child, position) => {
      const column = first[position]
      return column !== undefined && near(child.box.x, column.box.x)
    }),
  )
}

function paddingAround(box: Box, inner: Box): Sides {
  const inset = (value: number) => Math.max(0, Math.round(value))
  return {
    top: inset(inner.y - box.y),
    right: inset(BoxMachine.right(box) - BoxMachine.right(inner)),
    bottom: inset(BoxMachine.bottom(box) - BoxMachine.bottom(inner)),
    left: inset(inner.x - box.x),
  }
}

function fills(line: Line, width: number, near: Near): boolean {
  if (line.length < 2) return false
  const widths = line.map((child) => child.box.w)
  const middle = median(widths)
  return widths.every((value) => near(value, middle)) && near(lineBox(line).w, width)
}

function readGap(direction: Direction, lines: readonly Line[], near: Near, tolerance: number): Gap {
  if (direction === 'row' || direction === 'grid')
    return summary(
      gapsAlong(
        (lines[0] ?? []).map((child) => child.box),
        'x',
      ),
      near,
    )
  if (!stacked(lines, tolerance)) return summary([], near)
  return summary(gapsAlong(lines.map(lineBox), 'y'), near)
}

function summary(gaps: readonly number[], near: Near): Gap {
  if (gaps.length === 0) return {px: 0, uniform: true}
  const middle = median(gaps)
  return {px: Math.round(middle), uniform: gaps.every((gap) => near(gap, middle))}
}

function gapsAlong(boxes: readonly Box[], axis: Axis): number[] {
  return boxes.slice(1).map((box, index) => BoxMachine.start(box, axis) - BoxMachine.end(boxes[index] ?? box, axis))
}

function readAlign(direction: Direction, lines: readonly Line[], box: Box, near: Near): Align {
  const ordered = lines.flat()
  const only = ordered[0]
  if (ordered.length === 1 && only !== undefined) return centred(only.box, box, near) ? 'center' : 'start'
  if (direction === 'row' || direction === 'grid')
    return (
      crossAlignment(
        (lines[0] ?? []).map((child) => child.box),
        'y',
        near,
      ) ?? 'start'
    )
  return crossAlignment(lines.map(lineBox), 'x', near) ?? 'start'
}

function centred(inner: Box, outer: Box, near: Near): boolean {
  return (
    near(inner.x - outer.x, BoxMachine.right(outer) - BoxMachine.right(inner)) &&
    near(inner.y - outer.y, BoxMachine.bottom(outer) - BoxMachine.bottom(inner))
  )
}

function readSize(child: Placed, filled: readonly string[], near: Near): ChildSize {
  if (child.node.kind.type === 'text') return 'fit'
  if (filled.includes(child.node.id)) return 'fill'
  if (child.node.kind.type === 'box' && hugs(child, near)) return 'fit'
  return 'fixed'
}

function hugs(child: Placed, near: Near): boolean {
  const {box, glyph} = child
  if (glyph === null) return false
  return (['x', 'y'] as const).every(
    (axis) =>
      near(BoxMachine.start(box, axis), BoxMachine.start(glyph, axis)) &&
      near(BoxMachine.end(box, axis), BoxMachine.end(glyph, axis)),
  )
}
