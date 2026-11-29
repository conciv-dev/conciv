export * as StructureMachine from './structure-machine.js'
import type {Box, DesignNode, GateFacts} from '../model/design.js'
import {walkTree} from '../model/tree-machine.js'
import {BoxMachine} from '../geometry/box-machine.js'
import type {Tolerances} from '../tolerances.js'

type Rules = Tolerances['structure']

type Flat = {
  readonly id: string
  readonly type: string
  readonly name: string
  readonly box: Box
  readonly absolute: boolean
  readonly depth: number
  readonly index: number
  readonly wraps: boolean
}

type Within = Readonly<Record<string, string | null>>

type Page = {
  readonly items: readonly Flat[]
  readonly root: Flat
  readonly within: Within
  readonly floating: readonly string[]
  readonly decorations: readonly string[]
  readonly rules: Rules
}

type Part =
  | {readonly tag: 'node'; readonly item: Flat; readonly box: Box}
  | {readonly tag: 'layered'; readonly box: Box; readonly members: readonly Part[]; readonly virtual: boolean}
  | {
      readonly tag: 'arranged'
      readonly box: Box
      readonly direction: 'row' | 'column'
      readonly gap: string
      readonly children: readonly Part[]
      readonly virtual: boolean
    }
  | {readonly tag: 'single'; readonly part: Part; readonly box: Box}

type Entry = {
  readonly id: string
  readonly kind: string
  readonly name: string
  readonly box: Box
  readonly parent: string | null
  readonly leaf: boolean
  readonly direction?: 'row' | 'column'
  readonly gap?: string
}

type Emitted = {readonly records: readonly Entry[]; readonly counts: Readonly<{[first: string]: number}>}

const DRAWN = ['RECTANGLE', 'FRAME']
const ART = ['ELLIPSE', 'BOOLEAN_OPERATION', 'VECTOR']
const IMPLIED_ID = /^(?:w\d*|l):/u
const LAYER_PREFIX = 'l:'

export function structure(root: DesignNode, rules: Rules): DesignNode {
  if (root.figma === undefined) return root
  const visits = walkTree(root)
  const items = visits.map(({node, depth}, index): Flat => ({
    id: node.id,
    type: node.figma?.type ?? node.kind.type.toUpperCase(),
    name: node.figma?.name ?? '',
    box: node.figma?.box ?? node.box,
    absolute: node.figma?.absolute ?? false,
    depth,
    index,
    wraps: node.figma?.fields.layout?.wrap === 'WRAP',
  }))
  const parents: Within = Object.fromEntries(visits.map(({node, parent}) => [node.id, parent?.id ?? null]))
  const records = readRecords(items, parents, rules)
  const implied = records.filter((entry) => IMPLIED_ID.test(entry.id))
  const placed = reparent(items, implied, parents)
  const nodes = Object.fromEntries(visits.map(({node}) => [node.id, node]))
  const order = Object.fromEntries(items.map((item) => [item.id, item.index]))
  return rebuild({id: root.id, nodes, implied, parents: placed, order, records})
}

function readRecords(items: readonly Flat[], parents: Within, rules: Rules): readonly Entry[] {
  const root = items.find((item) => item.depth === 0) ?? items[0]
  if (root === undefined) return []
  const hostedWithin = hosted(items, parents, rules)
  const floated = float(items, root, hostedWithin)
  const page: Page = {items, root, within: floated.within, floating: floated.floating, decorations: [], rules}
  const decorated: Page = {...page, decorations: decorate(page)}
  return emitNode(decorated, root, null, {records: [], counts: {}}).records
}

function area(item: {readonly box: Box}): number {
  return item.box.w * item.box.h
}

function hosted(items: readonly Flat[], parents: Within, rules: Rules): Within {
  return Object.fromEntries(
    items.map((item) => {
      const siblings = items.filter((other) => other !== item && parents[other.id] === parents[item.id])
      const host = siblings
        .filter(
          (other) =>
            DRAWN.includes(other.type) &&
            BoxMachine.contains(other.box, item.box, rules.hostPx) &&
            area(other) > area(item),
        )
        .toSorted((a, b) => area(a) - area(b))[0]
      return [item.id, host?.id ?? parents[item.id] ?? null]
    }),
  )
}

function holdsCenter(ancestor: Flat, item: Flat): boolean {
  return BoxMachine.containsPoint(ancestor.box, BoxMachine.center(item.box))
}

function float(items: readonly Flat[], root: Flat, start: Within) {
  const byId = Object.fromEntries(items.map((item) => [item.id, item]))
  return items.reduce(
    (state: {within: Within; floating: readonly string[]}, item) => {
      const parentId = state.within[item.id] ?? null
      const first = parentId === null ? undefined : byId[parentId]
      if (!item.absolute || item === root || first === undefined || holdsCenter(first, item)) return state
      const climb = (ancestor: Flat | undefined): Flat | undefined => {
        if (ancestor === undefined || holdsCenter(ancestor, item) || ancestor === root) return ancestor
        const next = state.within[ancestor.id] ?? null
        return climb(next === null ? undefined : byId[next])
      }
      const ancestor = climb(first)
      if (ancestor === undefined) return state
      return {within: {...state.within, [item.id]: ancestor.id}, floating: [...state.floating, item.id]}
    },
    {within: start, floating: []},
  )
}

function touches(a: {readonly box: Box}, b: {readonly box: Box}): boolean {
  return BoxMachine.intersects(a.box, b.box)
}

function hasKids(page: Page, item: Flat): boolean {
  return page.items.some((other) => page.within[other.id] === item.id)
}

function leaves(item: Flat, parent: Flat, px: number): boolean {
  return !BoxMachine.contains(parent.box, item.box, px)
}

function decorate(page: Page): string[] {
  const {items, root, within, rules} = page
  const byId = Object.fromEntries(items.map((item) => [item.id, item]))
  const seeded = items.filter((item) => {
    if (hasKids(page, item) || item.type === 'TEXT' || item === root) return false
    const parentId = within[item.id] ?? null
    const parent = parentId === null ? undefined : byId[parentId]
    const siblings = items.filter((other) => other !== item && within[other.id] === within[item.id])
    const touching = siblings.filter(
      (other) =>
        touches(other, item) &&
        !BoxMachine.contains(item.box, other.box, rules.hostPx) &&
        !BoxMachine.contains(other.box, item.box, rules.hostPx),
    )
    const art = ART.includes(item.type) || item.type === 'GROUP'
    if (art && parent !== undefined && leaves(item, parent, rules.hostPx)) return true
    if (ART.includes(item.type) && touching.some((other) => other.type === 'TEXT' || hasKids(page, other))) return true
    const covers =
      parent !== undefined &&
      item.box.w >= parent.box.w * rules.coverShare &&
      item.box.h >= parent.box.h * rules.coverShare
    return item.absolute && touching.length > 0 && !covers
  })
  return grow(
    page,
    seeded.map((item) => item.id),
  )
}

function grow(page: Page, decorations: readonly string[]): string[] {
  const added = page.items.filter((item) => {
    if (decorations.includes(item.id) || hasKids(page, item) || item.type === 'TEXT' || !ART.includes(item.type))
      return false
    return page.items.some(
      (other) =>
        other !== item &&
        page.within[other.id] === page.within[item.id] &&
        decorations.includes(other.id) &&
        touches(other, item),
    )
  })
  if (added.length === 0) return [...decorations]
  return grow(page, [...decorations, ...added.map((item) => item.id)])
}

function kids(page: Page, id: string): Flat[] {
  return page.items.filter(
    (item) => page.within[item.id] === id && (item.box.w > 0 || item.box.h > 0) && !page.decorations.includes(item.id),
  )
}

function spans(page: Page, kid: Flat, container: Flat): boolean {
  return (
    kid.type !== 'TEXT' &&
    kid.box.w >= container.box.w * page.rules.spanShare &&
    kid.box.h >= container.box.h * page.rules.spanShare &&
    kids(page, kid.id).length === 0
  )
}

function record(emitted: Emitted, entry: Entry): Emitted {
  return {...emitted, records: [...emitted.records, entry]}
}

function emitNode(page: Page, item: Flat, parent: string | null, emitted: Emitted): Emitted {
  const all = kids(page, item.id)
  const floating = all.filter((kid) => page.floating.includes(kid.id) && !spans(page, kid, item))
  const rest = all.filter((kid) => !spans(page, kid, item) && !floating.includes(kid))
  const own = record(emitted, {
    id: item.id,
    kind: item.type.toLowerCase(),
    name: item.name,
    box: item.box,
    parent,
    leaf: rest.length === 0,
  })
  const withKids = rest.length === 0 ? own : emitKids(page, item, rest, decorationsUnder(page, item, own))
  return floating.reduce((state, kid) => emitNode(page, kid, item.id, state), withKids)
}

function decorationsUnder(page: Page, item: Flat, emitted: Emitted): Emitted {
  return page.items
    .filter((other) => page.within[other.id] === item.id && page.decorations.includes(other.id))
    .reduce(
      (state, other) =>
        record(state, {
          id: other.id,
          kind: 'decoration',
          name: other.name,
          box: other.box,
          parent: item.id,
          leaf: true,
        }),
      emitted,
    )
}

function emitKids(page: Page, item: Flat, rest: readonly Flat[], emitted: Emitted): Emitted {
  const parts = rest.map((kid): Part => ({tag: 'node', item: kid, box: kid.box}))
  if (!item.wraps) return emitArranged(page, arrange(parts, page.rules), item.id, emitted)
  return parts.reduce((state, part) => emitPart(page, part, item.id, state), emitted)
}

function listParts(part: Part): readonly Part[] {
  if (part.tag === 'single') return [part.part]
  if (part.tag === 'arranged') return part.children
  if (part.tag === 'layered') return part.members
  return []
}

function firstId(part: Part): string {
  if (part.tag === 'node') return part.item.id
  const first = listParts(part)[0]
  return first === undefined ? '' : firstId(first)
}

function pageIndex(part: Part): number {
  return part.tag === 'node' ? part.item.index : -1
}

function emitArranged(page: Page, arranged: Part, parent: string, emitted: Emitted): Emitted {
  return listParts(arranged).reduce((state, child) => {
    if ((child.tag === 'arranged' || child.tag === 'layered') && child.virtual) {
      const first = firstId(child)
      const count = (state.counts[first] ?? 0) + 1
      const id = count === 1 ? `w:${first}` : `w${count}:${first}`
      const counted = {...state, counts: {...state.counts, [first]: count}}
      const recorded = record(counted, {
        id,
        kind: 'wrapper',
        name: '',
        box: child.box,
        parent,
        leaf: false,
        ...(child.tag === 'arranged' ? {direction: child.direction, gap: child.gap} : {}),
      })
      return emitArranged(page, child, parent, recorded)
    }
    if (child.tag === 'layered') {
      const recorded = record(state, {
        id: `${LAYER_PREFIX}${firstId(child)}`,
        kind: 'layered',
        name: '',
        box: child.box,
        parent,
        leaf: false,
      })
      const base = child.members.toSorted((p, q) => area(q) - area(p))[0]
      if (base === undefined) return recorded
      return child.members
        .filter((member) => member !== base)
        .toSorted((p, q) => pageIndex(p) - pageIndex(q))
        .reduce((inner, member) => emitPart(page, member, parent, inner), emitPart(page, base, parent, recorded))
    }
    return emitPart(page, child, parent, state)
  }, emitted)
}

function emitPart(page: Page, part: Part, parent: string, emitted: Emitted): Emitted {
  if (part.tag === 'node') return emitNode(page, part.item, parent, emitted)
  return emitArranged(page, {tag: 'single', part, box: part.box}, parent, emitted)
}

function arrange(items: readonly Part[], rules: Rules): Part {
  const members = clusters(items, rules)
  const only = members[0]
  if (members.length === 1 && only !== undefined)
    return only.tag === 'layered' ? only : {tag: 'single', part: only, box: only.box}
  const gapX = maxGap(members, 'x', rules)
  const gapY = maxGap(members, 'y', rules)
  if (gapX === null && gapY === null) return {tag: 'layered', box: boxAround(members), members, virtual: false}
  const axis = gapY === null ? 'x' : 'y'
  const {parts, gaps} = split(members, axis, rules)
  const children = parts.map((part): Part => {
    const single = part[0]
    if (part.length === 1 && single !== undefined) return single
    return asVirtual(arrange(part, rules))
  })
  return (
    readGrid(axis, children, gaps, members, rules) ?? {
      tag: 'arranged',
      box: boxAround(members),
      direction: axis === 'x' ? 'row' : 'column',
      gap: gapWords(gaps, children, rules),
      children,
      virtual: false,
    }
  )
}

function asVirtual(part: Part): Part {
  if (part.tag === 'arranged' || part.tag === 'layered') return {...part, virtual: true}
  return part
}

function readGrid(
  axis: 'x' | 'y',
  children: readonly Part[],
  gaps: readonly number[],
  members: readonly Part[],
  rules: Rules,
) {
  const rows = children.flatMap((child) =>
    child.tag === 'arranged' && child.virtual && child.direction === 'row' ? [child] : [],
  )
  const first = rows[0]
  const cell = first?.children[0]
  if (axis !== 'y' || children.length < 2 || rows.length !== children.length || first === undefined) return null
  const counts = rows.map((row) => row.children.length)
  if (cell === undefined || Math.max(...counts) - Math.min(...counts) > rules.gridCountSlack) return null
  if (!rows.every((row) => row.children.every((kid) => Math.abs(kid.box.w - cell.box.w) <= rules.gridPx))) return null
  const grid: Part = {
    tag: 'arranged',
    box: boxAround(members),
    direction: 'row',
    gap: `${first.gap} between columns and ${gaps[0] ?? 0} between rows`,
    children: rows.flatMap((row) => row.children),
    virtual: false,
  }
  return grid
}

function gapWords(gaps: readonly number[], children: readonly Part[], rules: Rules): string {
  const first = gaps[0] ?? 0
  const uniform = gaps.every((gap) => Math.abs(gap - first) <= rules.gapUniformPx)
  if (children.length === 2 && first > rules.spaceBetweenGap) return 'space between'
  if (uniform)
    return `${first}${first < rules.negativeGap ? ' (the later item overlaps the earlier one by that much: a negative margin on it, never a px size)' : ''}`
  if (gaps.length > 2) return 'varies (sub-groups not drawn; group by meaning)'
  const negative = gaps.some((gap) => gap < rules.negativeGap)
  return `${gaps.join('/')}${negative ? ' (a negative gap means the later item overlaps the earlier one by that much: a negative margin on it)' : ''}`
}

function clusters(items: readonly Part[], rules: Rules): Part[] {
  const groups = items.reduce<Part[][]>((found, item) => {
    const hit = found.filter((group) => group.some((other) => overlaps(other.box, item.box, rules)))
    return [...found.filter((group) => !hit.includes(group)), [item, ...hit.flat()]]
  }, [])
  return groups.map((group): Part => {
    const single = group[0]
    if (group.length === 1 && single !== undefined) return single
    return {tag: 'layered', box: boxAround(group), members: group, virtual: false}
  })
}

function split(members: readonly Part[], axis: 'x' | 'y', rules: Rules) {
  const at = (part: Part) => BoxMachine.start(part.box, axis)
  const size = (part: Part) => BoxMachine.extent(part.box, axis)
  const sorted = members.toSorted((a, b) => at(a) - at(b))
  const head = sorted[0]
  if (head === undefined) return {parts: [], gaps: []}
  const start = {parts: [[head]], gaps: [] as readonly number[], end: at(head) + size(head), endItem: head}
  const done = sorted.slice(1).reduce((state, item) => {
    const slack = Math.min(size(item), size(state.endItem)) * rules.splitSlack
    const opens = at(item) - state.end >= -slack
    const parts = opens
      ? [...state.parts, [item]]
      : [...state.parts.slice(0, -1), [...(state.parts.at(-1) ?? []), item]]
    const gaps = opens ? [...state.gaps, Math.round(at(item) - state.end)] : state.gaps
    const further = at(item) + size(item) > state.end
    return {parts, gaps, end: further ? at(item) + size(item) : state.end, endItem: further ? item : state.endItem}
  }, start)
  return {parts: done.parts, gaps: done.gaps}
}

function maxGap(members: readonly Part[], axis: 'x' | 'y', rules: Rules): number | null {
  const {parts, gaps} = split(members, axis, rules)
  return parts.length > 1 ? Math.max(...gaps) : null
}

function overlaps(a: Box, b: Box, rules: Rules): boolean {
  const shared = BoxMachine.overlapArea(a, b)
  return shared > 0 && shared >= Math.min(BoxMachine.area(a), BoxMachine.area(b)) * rules.overlapShare
}

function boxAround(parts: readonly Part[]): Box {
  return BoxMachine.union(parts.map((part) => part.box))
}

function readGate(entry: Entry): GateFacts {
  return {
    kind: entry.kind,
    leaf: entry.leaf,
    parent: entry.parent,
    ...(entry.direction === undefined ? {} : {direction: entry.direction}),
  }
}

function reparent(items: readonly Flat[], implied: readonly Entry[], original: Within): Within {
  const start: Within = {
    ...Object.fromEntries(items.map((item) => [item.id, original[item.id] ?? null])),
    ...Object.fromEntries(implied.map((entry) => [entry.id, entry.parent])),
  }
  return [...items, ...implied].reduce((parents, item) => {
    const within = parents[item.id] ?? null
    if (within === null) return parents
    const holder = implied
      .filter(
        (wrapper) =>
          wrapper.id !== item.id &&
          parents[wrapper.id] === within &&
          area(wrapper) > area(item) &&
          BoxMachine.contains(wrapper.box, item.box, 1),
      )
      .toSorted((a, b) => area(a) - area(b))[0]
    return holder === undefined ? parents : {...parents, [item.id]: holder.id}
  }, start)
}

function rebuild(input: {
  readonly id: string
  readonly nodes: Readonly<{[id: string]: DesignNode}>
  readonly implied: readonly Entry[]
  readonly parents: Within
  readonly order: Readonly<{[id: string]: number}>
  readonly records: readonly Entry[]
}): DesignNode {
  const {id, nodes, implied, parents, order, records} = input
  const children = Object.entries(parents)
    .flatMap(([child, parent]) => (parent === id ? [child] : []))
    .map((child) => rebuild({...input, id: child}))
    .toSorted((a, b) => firstOrder(a, order) - firstOrder(b, order))
  const entry = records.find((each) => each.id === id)
  const gate = entry === undefined ? {} : {gate: readGate(entry)}
  const known = nodes[id]
  if (known !== undefined) return {...known, ...gate, children}
  const group = implied.find((each) => each.id === id)
  const box = group?.box ?? BoxMachine.EMPTY
  const direction = group?.direction
  const mode = direction === undefined ? null : direction === 'row' ? 'HORIZONTAL' : 'VERTICAL'
  return {
    id,
    box: BoxMachine.rounded(box),
    hash: '',
    implied: true,
    figma: {
      type: 'GROUP',
      name: id.startsWith(LAYER_PREFIX) ? 'implied layer' : 'implied group',
      absolute: false,
      mode,
      box,
      fields: group?.gap === undefined ? {} : {gapWords: group.gap},
    },
    ...gate,
    kind: {type: 'box', border: null, radius: 0},
    children,
  }
}

function firstOrder(node: DesignNode, order: Readonly<{[id: string]: number}>): number {
  const own = order[node.id]
  if (own !== undefined) return own
  return Math.min(Number.POSITIVE_INFINITY, ...node.children.map((child) => firstOrder(child, order)))
}
