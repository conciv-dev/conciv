export * as GateMachine from './gate-machine.js'
import {groupBy, keyBy, partition} from 'es-toolkit'
import type {Box, Design, DesignNode, GateFacts} from '../model/design.js'
import type {Counts, Coverage, Magnitude, Row} from '../model/check.js'
import type {Live} from '../model/live.js'
import {walkTree} from '../model/tree-machine.js'
import {BoxMachine} from '../geometry/box-machine.js'
import {MEDIA_PROPERTIES, type Tolerances} from '../tolerances.js'
import type {IdReads, Named} from './id-tree-machine.js'
import type {Look} from './look-machine.js'
import {paintRows} from './paint-machine.js'
import {readWraps, wrapText, type Inked} from './wraps-machine.js'

export type Gate = {
  readonly rows: readonly Row[]
  readonly slight: readonly Row[]
  readonly coverage: Coverage
  readonly counts: Counts
}

type Side = 'shorter' | 'taller'

type Record = {
  readonly id: string
  readonly kind: string
  readonly name: string
  readonly box: Box
  readonly parent: string | null
  readonly leaf: boolean
  readonly anchor: number
  readonly direction?: 'row' | 'column'
}

type Placed = {readonly record: Record; readonly box: Box | null}

type Measure = {readonly a: number; readonly b: number; readonly position: boolean}

type Draft = {
  readonly head: string
  readonly kind?: string
  readonly property: string
  readonly measured?: Measure
  readonly pin?: boolean
  readonly expected?: string
  readonly actual?: string
}

type Ctx = {
  readonly rules: Tolerances
  readonly first: (id: string) => Live | undefined
  readonly kidsFor: (id: string) => Placed[]
  readonly causes: (id: string) => string
}

const TEXT_ANCHORS: Readonly<{[align: string]: number}> = {CENTER: 0.5, RIGHT: 1}
const FLAT_KINDS = ['text', 'line']
const AXES = {
  w: {property: 'width', less: 'narrower', more: 'wider', edge: 'x'},
  h: {property: 'height', less: 'shorter', more: 'taller', edge: 'y'},
} as const

export function readGate(input: {
  readonly design: Design
  readonly looks: readonly Look[]
  readonly reads: IdReads
  readonly live: Live
  readonly inked: Inked | null
  readonly rules: Tolerances
}): Gate {
  const {reads, rules} = input
  const records = readRecords(input.design.root, rules)
  const byId = keyBy(records, (record) => record.id)
  const held = heldTexts(input.design.root, reads)
  const first = (id: string) => {
    const element = reads.of(id)[0]
    return element === undefined || !held.includes(id) ? element : textBoxed(element)
  }
  const grouped = groupBy(records, (record) => record.parent ?? '')
  const drawn = (record: Record) =>
    first(record.id) !== undefined || bordered(record, byId, first, grouped[record.parent ?? ''] ?? [], rules)
  const kidsFor = (id: string): Placed[] =>
    (grouped[id] ?? []).map((record) => {
      const element = first(record.id)
      return {record, box: element === undefined ? null : BoxMachine.rounded(element.bounds)}
    })
  const wraps = readWraps(input.looks, first, input.inked)
  const explainer = (id: string | null, side: Side): string | null => {
    const record = id === null ? undefined : byId[id]
    if (record === undefined) return null
    const element = first(record.id)
    if (element !== undefined && heightSide(record, element, rules) === side) return record.id
    return explainer(record.parent, side)
  }
  const causes = (id: string) =>
    wraps
      .filter(
        (wrap) =>
          wrap.line === null &&
          explainer(byId[wrap.node]?.parent ?? null, wrap.lines > wrap.frame ? 'taller' : 'shorter') === id,
      )
      .map((wrap) => `; ${byId[wrap.node]?.name ?? ''} [${wrap.node}] ${wrapText(wrap)}`)
      .join('')
  const ctx: Ctx = {rules, first, kidsFor, causes}
  const wrapRows = wraps.flatMap((wrap): Row[] => {
    const record = byId[wrap.node]
    const element = first(wrap.node)
    if (record === undefined || element === undefined) return []
    return [
      {
        ...base(record, reads.named(record.id)),
        kind: record.kind,
        text: `${label(record, element)}: ${wrapText(wrap)}`,
        magnitude: 'reflow',
        property: 'lines',
        expected: wrap.line === null ? `${wrap.frame}` : `${wrap.line.drawn}px`,
        actual: wrap.line === null ? `${wrap.lines}` : `${wrap.line.page}px`,
        delta: wrap.line === null ? wrap.lines - wrap.frame : wrap.line.page - wrap.line.drawn,
      },
    ]
  })
  const rows = records.flatMap((record) => {
    const element = first(record.id)
    if (element === undefined) return []
    const parent = record.parent === null ? undefined : byId[record.parent]
    const parentElement = parent === undefined ? undefined : first(parent.id)
    return drafts(ctx, record, element, parent, parentElement).map((draft) =>
      word(record, reads.named(record.id), draft, rules),
    )
  })
  const coverage: Coverage = {
    nodes: records.length,
    mapped: records.filter((record) => reads.mapped(record.id)).length,
    rendered: records.filter(drawn).length,
    missing: records.filter((record) => !drawn(record)).map((record) => record.id),
    notRendered: records
      .filter((record) => reads.mapped(record.id) && first(record.id) === undefined)
      .map((record) => record.id),
    candidates: [],
    revoted: [],
    dupes: records.filter((record) => reads.of(record.id).length > 1).map((record) => record.id),
  }
  const painted = [...wrapRows, ...rows, ...paintRows({looks: input.looks, reads, live: input.live, held, rules})].map(
    (row) => mediaNote(row, reads.of(row.node)[0]),
  )
  const [slight, kept] = partition(painted, (row) => row.magnitude === 'slightly')
  return {rows: kept, slight, coverage, counts: countRows(painted)}
}

function base(record: Record, named: Named) {
  return {
    node: record.id,
    id: named.id ?? record.id,
    name: record.name,
    selector: named.selector,
    source: named.source,
    confidence: named.confidence ?? 0,
    margin: named.margin ?? 0,
  }
}

function mediaNote(row: Row, element: Live | undefined): Row {
  const property = row.property === undefined ? undefined : MEDIA_PROPERTIES[row.property]
  const media = property === undefined ? undefined : element?.styles.media[property]
  return media === undefined ? row : {...row, text: `${row.text}, set by ${media}`}
}

function bordered(
  record: Record,
  byId: Readonly<{[id: string]: Record}>,
  first: Ctx['first'],
  siblings: readonly Record[],
  rules: Tolerances,
) {
  const frame = record.parent === null ? undefined : byId[record.parent]
  if (record.kind !== 'line' || frame === undefined) return false
  return [frame, ...siblings.filter((sibling) => sibling !== record)].some((holder) => {
    const side = lineSide(record.box, holder.box, rules.geometryPx)
    return (first(holder.id)?.styles.border.sides ?? []).some((shown) => shown.side === side)
  })
}

function lineSide(line: Box, frame: Box, px: number): string | null {
  const close = (a: number, b: number) => Math.abs(a - b) <= px
  const flat = line.h < 1
  const upright = line.w < 1
  if (flat && close(line.y, BoxMachine.bottom(frame))) return 'bottom'
  if (flat && close(line.y, frame.y)) return 'top'
  if (upright && close(line.x, frame.x)) return 'left'
  if (upright && close(line.x, BoxMachine.right(frame))) return 'right'
  return null
}

function heldTexts(root: DesignNode, reads: IdReads): string[] {
  return walkTree(root).flatMap(({node, parent}) => {
    const own = reads.of(node.id)[0]
    if (node.kind.type !== 'text' || parent === null || own === undefined || own.textBox === null) return []
    return reads.of(parent.id)[0]?.path === own.path || besideIcon(own) ? [node.id] : []
  })
}

function besideIcon(element: Live): boolean {
  return element.children.length > 0 && element.children.every(textless)
}

function textless(element: Live): boolean {
  return element.text === '' && element.children.every(textless)
}

function textBoxed(element: Live): Live {
  if (element.textBox === null) return element
  return {...element, bounds: element.textBox, styles: {...element.styles, sizing: {width: 'auto', height: 'auto'}}}
}

function readRecords(root: DesignNode, rules: Tolerances): Record[] {
  return walkTree(root).flatMap(({node, parent}): Record[] => {
    const gate: GateFacts | undefined =
      node.gate ??
      (node.figma === undefined
        ? {kind: node.kind.type, leaf: node.children.length === 0, parent: parent?.id ?? null}
        : undefined)
    if (gate === undefined) return []
    const align = node.figma?.fields.font?.align ?? ''
    return [
      {
        id: node.id,
        kind: gate.kind,
        name: node.figma?.name ?? '',
        box: {...(node.figma?.box ?? node.box), h: contentHeight(node, rules)},
        parent: gate.parent,
        leaf: gate.leaf,
        anchor: gate.kind === 'text' ? (TEXT_ANCHORS[align] ?? 0) : 0,
        ...(gate.direction === undefined ? {} : {direction: gate.direction}),
      },
    ]
  })
}

function contentHeight(node: DesignNode, rules: Tolerances): number {
  const box = node.figma?.box ?? node.box
  const flow = node.figma?.fields.layout
  const kids = node.children.filter((kid) => kid.figma?.absolute !== true)
  if (flow === undefined || (flow.mode !== 'HORIZONTAL' && flow.mode !== 'VERTICAL') || kids.length === 0) return box.h
  if (!inFlow(kids, flow.mode, flow.gap, rules.geometryPx)) return box.h
  const [top, , bottom] = flow.pad
  const heights = kids.map((kid) => contentHeight(kid, rules))
  const content =
    flow.mode === 'VERTICAL'
      ? heights.reduce((sum, h) => sum + h, 0) + flow.gap * (kids.length - 1)
      : Math.max(...heights)
  return Math.max(box.h, top + content + bottom)
}

function inFlow(kids: readonly DesignNode[], mode: string, gap: number, px: number): boolean {
  const axis = mode === 'VERTICAL' ? 'y' : 'x'
  return kids.every((kid, index) => {
    const before = kids[index - 1]
    if (before === undefined) return true
    const a = before.figma?.box ?? before.box
    const b = kid.figma?.box ?? kid.box
    return Math.abs(BoxMachine.start(b, axis) - (BoxMachine.end(a, axis) + gap)) <= px
  })
}

function container(record: Record): boolean {
  return !record.leaf || record.kind === 'wrapper' || record.kind === 'layered'
}

function drafts(
  ctx: Ctx,
  record: Record,
  element: Live,
  parent: Record | undefined,
  parentElement: Live | undefined,
): Draft[] {
  const text = label(record, element)
  const box = BoxMachine.rounded(element.bounds)
  const positioned =
    parent === undefined || parentElement === undefined
      ? []
      : (displacedDraft(ctx, text, record, box, parent, parentElement) ??
        positionDrafts(ctx, text, record, element, box, parent, parentElement))
  return [
    ...pinDrafts(text, record, element),
    ...boxDrafts(ctx, text, record, element, box),
    ...directionDrafts(text, record, element),
    ...positioned,
  ]
}

function pinDrafts(text: string, record: Record, element: Live): Draft[] {
  const width = element.styles.sizing.width === 'fixed'
  const height = element.styles.sizing.height === 'fixed'
  const sizing = {expected: 'auto', actual: 'fixed', pin: true}
  return [
    ...(container(record) && width
      ? [{head: `${text}: pins width; the design box fills or hugs`, property: 'width sizing', ...sizing}]
      : []),
    ...(container(record) && height
      ? [
          {
            head: `${text}: pins height; the design box takes its height from its children`,
            property: 'height sizing',
            ...sizing,
          },
        ]
      : []),
    ...(record.kind === 'text' && (width || height)
      ? [{head: `${text}: text has a pixel size; it should fit its text`, property: 'text sizing', ...sizing}]
      : []),
  ]
}

function boxDrafts(ctx: Ctx, text: string, record: Record, element: Live, box: Box): Draft[] {
  const gate = ctx.rules.gate
  const tolerance = record.leaf ? gate.leafShare : gate.containerShare
  const far = container(record) && Math.abs(box.w - record.box.w) > gate.farPx
  const width = widthWord(box.w, record.box.w, tolerance, far)
  const side = heightSide(record, element, ctx.rules)
  return [
    ...(width !== null && !FLAT_KINDS.includes(record.kind)
      ? [
          {
            head: `${text}: ${contentWord(ctx, record, element, 'w') ?? width}`,
            measured: {a: box.w, b: record.box.w, position: false},
            property: 'width',
          },
        ]
      : []),
    ...(side !== null
      ? [
          {
            head: `${text}: ${contentWord(ctx, record, element, 'h') ?? `box ${side} than the design`}${ctx.causes(record.id)}`,
            measured: {a: box.h, b: record.box.h, position: false},
            property: 'height',
          },
        ]
      : []),
  ]
}

function directionDrafts(text: string, record: Record, element: Live): Draft[] {
  const want = record.direction === 'row' ? 'row' : 'column'
  const direction = element.styles.flexDirection
  if (record.direction === undefined || !element.styles.display.includes('flex') || direction.startsWith(want))
    return []
  return [
    {
      head: `${text}: flex-direction ${direction}; the design is a ${want}`,
      property: 'flex-direction',
      expected: want,
      actual: direction,
    },
  ]
}

function displacedDraft(
  ctx: Ctx,
  text: string,
  record: Record,
  drawn: Box,
  parent: Record,
  parentElement: Live,
): Draft[] | null {
  const held = BoxMachine.rounded(parentElement.bounds)
  const place = {...record.box, x: record.box.x + held.x - parent.box.x, y: record.box.y + held.y - parent.box.y}
  if (!BoxMachine.outsideWindow(place, drawn, ctx.rules.figmaPair)) return null
  const dx = Math.round(drawn.x - place.x)
  const dy = Math.round(drawn.y - place.y)
  const across = dx === 0 ? [] : [`${Math.abs(dx)}px ${dx > 0 ? 'right' : 'left'}`]
  const down = dy === 0 ? [] : [`${Math.abs(dy)}px ${dy > 0 ? 'below' : 'above'}`]
  const where = `${[...across, ...down].join(' and ')}${down.length === 0 ? ' of' : ''}`
  return [
    {
      head: `${text}: drawn ${where} its place`,
      measured: {a: Math.round(Math.hypot(dx, dy)), b: 0, position: true},
      kind: 'displaced',
      property: 'displaced',
    },
  ]
}

function heightSide(record: Record, element: Live, rules: Tolerances): Side | null {
  const gate = rules.gate
  const box = BoxMachine.rounded(element.bounds)
  const tolerance = record.leaf ? gate.leafShare : gate.containerShare
  const far = container(record) && Math.abs(box.h - record.box.h) > gate.farPx
  const ratio = box.h / record.box.h
  if (FLAT_KINDS.includes(record.kind) || record.box.h <= gate.flatPx) return null
  if (!(ratio < 1 - tolerance - gate.heightSlack || ratio > 1 + tolerance + gate.heightSlack || far)) return null
  return ratio < 1 ? 'shorter' : 'taller'
}

export function label(
  record: {readonly kind: string; readonly name: string; readonly id: string},
  element: Live,
): string {
  return `${record.kind} ${record.name} [${record.id}] ${element.tag}.${element.hints[0] ?? ''}`
}

function widthWord(rendered: number, design: number, tolerance: number, far: boolean): string | null {
  const ratio = rendered / design
  if (ratio < 1 - tolerance || (far && rendered < design)) return 'box narrower than the design'
  if (ratio > 1 + tolerance || (far && rendered > design)) return 'box wider than the design'
  return null
}

function contentWord(ctx: Ctx, record: Record, element: Live, axis: 'w' | 'h'): string | null {
  const words = AXES[axis]
  if (record.leaf || element.styles.sizing[words.property] !== 'auto') return null
  const less = BoxMachine.rounded(element.bounds)[axis] < record.box[axis]
  const px = ctx.rules.geometryPx
  const named = ctx
    .kidsFor(record.id)
    .flatMap((kid) => (kid.box === null ? [] : [{kid, by: kid.box[axis] - kid.record.box[axis]}]))
    .filter(({by}) => (less ? by < -px : by > px))
    .toSorted((a, b) => Math.abs(b.by) - Math.abs(a.by))
    .slice(0, ctx.rules.gate.namedKids)
  if (named.length === 0) return null
  const list = named.map(({kid}) => `${kid.record.name} [${kid.record.id}]`).join(', ')
  return `its content is ${less ? words.less : words.more} than the design: ${list}`
}

function placedBy(
  ctx: Ctx,
  record: Record,
  element: Live,
  parentElement: Live,
  siblings: readonly Placed[],
  axis: 'w' | 'h',
  off: number,
): string {
  const words = AXES[axis]
  const flow = parentElement.styles.flexDirection.startsWith('column') ? 'h' : 'w'
  if (!parentElement.styles.display.includes('flex') || flow !== axis) return ''
  const at = parentElement.children.findIndex((child) => child.path === element.path)
  const shown = at < 0 ? [] : parentElement.children.slice(0, at).toReversed()
  const found = siblings
    .filter((kid) => kid.record.box[words.edge] < record.box[words.edge])
    .toSorted((a, b) => b.record.box[words.edge] - a.record.box[words.edge])
    .flatMap((kid, index) => {
      const fallback = shown[index]
      const box = kid.box ?? (fallback === undefined ? null : BoxMachine.rounded(fallback.bounds))
      return box === null ? [] : [{kid, by: box[axis] - kid.record.box[axis]}]
    })
    .find(({by}) => Math.abs(by - off) <= ctx.rules.geometryPx)
  if (found === undefined) return ''
  const holder = found.kid.record
  return `, placed by ${holder.name} [${holder.id}] which is ${found.by > 0 ? words.more : words.less} than the design`
}

function positionDrafts(
  ctx: Ctx,
  text: string,
  record: Record,
  element: Live,
  box: Box,
  parent: Record,
  parentElement: Live,
): Draft[] {
  const parentBox = BoxMachine.rounded(parentElement.bounds)
  const siblings = ctx.kidsFor(parent.id)
  const shift = ctx.rules.slightShiftPx
  const left = Math.round(box.x + box.w * record.anchor - parentBox.x)
  const wantLeft = Math.round(record.box.x + record.box.w * record.anchor - parent.box.x)
  const top = box.y - parentBox.y
  const wantTop = record.box.y - parent.box.y
  return [
    ...(Math.abs(left - wantLeft) > shift
      ? [
          {
            head: `${text}: sits ${left - wantLeft > 0 ? 'further right' : 'further left'} inside its parent than the design${placedBy(ctx, record, element, parentElement, siblings, 'w', left - wantLeft)}`,
            measured: {a: left, b: wantLeft, position: true},
            property: 'left',
          },
        ]
      : []),
    ...(Math.abs(top - wantTop) > shift
      ? [
          {
            head: `${text}: sits ${top - wantTop > 0 ? 'lower' : 'higher'} inside its parent than the design${placedBy(ctx, record, element, parentElement, siblings, 'h', top - wantTop)}`,
            measured: {a: top, b: wantTop, position: true},
            property: 'top',
          },
        ]
      : []),
  ]
}

function word(record: Record, named: Named, draft: Draft, rules: Tolerances): Row {
  const head = {...base(record, named), kind: draft.kind ?? record.kind, property: draft.property}
  const {measured} = draft
  if (measured === undefined)
    return {
      ...head,
      text: draft.head,
      magnitude: draft.pin === true ? 'pin' : 'other',
      ...(draft.expected === undefined ? {} : {expected: draft.expected}),
      ...(draft.actual === undefined ? {} : {actual: draft.actual}),
    }
  const magnitude = readMagnitude(measured, rules)
  return {
    ...head,
    text: `${draft.head} (${magnitude})`,
    magnitude,
    expected: `${measured.b}px`,
    actual: `${measured.a}px`,
    delta: measured.a - measured.b,
  }
}

export function readMagnitude(measured: Measure, rules: Tolerances): Magnitude {
  const gate = rules.gate
  const distance = Math.abs(measured.a - measured.b)
  if (measured.position)
    return distance < rules.slightShiftPx ? 'slightly' : distance < gate.nearPx ? 'noticeably' : 'much'
  const ratio = distance / Math.max(Math.abs(measured.b), 1)
  if (distance < gate.slightPx || (ratio < gate.slightShare && distance < gate.nearPx)) return 'slightly'
  return ratio < gate.noticeShare && distance < gate.noticePx ? 'noticeably' : 'much'
}

export function countRows(rows: readonly Row[]): Counts {
  const count = (magnitude: Magnitude) => rows.filter((row) => row.magnitude === magnitude).length
  return {
    much: count('much'),
    noticeably: count('noticeably'),
    slightly: count('slightly'),
    pins: count('pin'),
    other: count('other'),
    reflow: count('reflow'),
    paint: count('paint'),
    drift: count('token-drift'),
    rows: rows.length - count('slightly'),
  }
}
