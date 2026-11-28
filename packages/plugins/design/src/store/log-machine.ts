export * as LogMachine from './log-machine.js'
import type {Design, DesignNode} from '../model/design.js'
import type {Round, Row} from '../model/check.js'
import type {Mapping} from '../check/id-tree-machine.js'

export type Field = string | number | boolean | null | readonly string[]

export type LogRecord = {
  readonly source: Source
  readonly round: number
  readonly fields: Readonly<Record<string, Field>>
  readonly imageMismatch?: Readonly<Record<string, number>>
}

export const SOURCES = [
  'rounds',
  'rows',
  'missing',
  'candidates',
  'widths',
  'regions',
  'fom',
  'nodes',
  'hints',
  'node_components',
] as const
export type Source = (typeof SOURCES)[number]

export function logEffects(input: {
  readonly before: readonly Round[]
  readonly check: {readonly rounds: readonly Round[]; readonly mapping: Mapping}
  readonly design: Design
  readonly imageMismatch: Readonly<Record<string, number>>
}): {readonly type: 'log'; readonly records: readonly LogRecord[]}[] {
  const {before, check, design} = input
  const round = check.rounds.length > before.length ? check.rounds.at(-1) : undefined
  if (round === undefined) return []
  const records = roundRecords({
    round,
    design,
    mapping: check.mapping,
    firstRound: before.length === 0,
    imageMismatch: input.imageMismatch,
  })
  return [{type: 'log', records}]
}

export function roundRecords(input: {
  readonly round: Round
  readonly design: Design
  readonly mapping: Mapping
  readonly firstRound: boolean
  readonly imageMismatch: Readonly<Record<string, number>>
}): LogRecord[] {
  const {round, design} = input
  const at = (source: Source, fields: Record<string, Field>): LogRecord => ({
    source,
    round: round.round,
    fields: {frame: round.frame, width: round.width, ...fields},
  })
  return [
    {...at('rounds', roundFields(round)), imageMismatch: input.imageMismatch},
    ...[...round.rows, ...round.slight].map((row) => at('rows', rowFields(row))),
    ...missingRecords(round).map((fields) => at('missing', fields)),
    ...round.coverage.candidates.flatMap((entry) =>
      entry.candidates.map((candidate) =>
        at('candidates', {node: entry.node, selector: candidate.selector, score: candidate.score}),
      ),
    ),
    ...round.widths.map((entry) => {
      const reflow = round.reflow.find((each) => each.width === entry.width)
      return at('widths', {
        measured: entry.width,
        from: entry.from,
        root_height: reflow?.rootHeight ?? null,
        overflow_x: reflow?.overflowX ?? null,
      })
    }),
    ...regionRecords(round).map((fields) => at('regions', fields)),
    ...fomRecords(input.mapping, design).map((fields) => at('fom', fields)),
    ...(input.firstRound ? walkNodes(design.root, null, 0).map((fields) => at('nodes', fields)) : []),
  ]
}

function roundFields(round: Round): Record<string, Field> {
  const {counts, coverage} = round
  return {
    verdict: round.verdict,
    route: round.route,
    much: counts.much,
    noticeably: counts.noticeably,
    slightly: counts.slightly,
    pins: counts.pins,
    other: counts.other,
    reflow: counts.reflow,
    paint: counts.paint,
    drift: counts.drift,
    rows_count: counts.rows,
    nodes: coverage.nodes,
    mapped: coverage.mapped,
    rendered: coverage.rendered,
    revoted: coverage.revoted.length,
    pixel_share: round.pixels?.share ?? null,
    unsettled: round.unsettled,
    broken: round.broken?.line ?? null,
    broken_by: round.broken?.by ?? null,
    reasons: round.reasons,
    fonts_waited_ms: round.fontsWaitedMs,
    tree: round.tree,
    ...progressFields(round.progress),
  }
}

function progressFields(progress: Round['progress']): Record<string, Field> {
  if (progress === null)
    return {
      pixel_before: null,
      closed: null,
      opened: null,
      kept: null,
      gained: [],
      lost: [],
      changed_ratio: null,
      changed_regions: null,
      note: null,
    }
  return {
    pixel_before: progress.pixels.before,
    closed: progress.closed,
    opened: progress.opened,
    kept: progress.kept.length,
    gained: progress.mapped.gained,
    lost: progress.mapped.lost,
    changed_ratio: progress.changed?.ratio ?? null,
    changed_regions: progress.changed?.count ?? null,
    note: progress.note,
  }
}

function rowFields(row: Row): Record<string, Field> {
  return {
    node: row.node,
    id: row.id,
    name: row.name,
    selector: row.selector,
    source: row.source,
    confidence: row.confidence,
    margin: row.margin,
    kind: row.kind,
    text: row.text,
    magnitude: row.magnitude,
    at_width: row.width ?? null,
    token: row.token ?? null,
    component: row.component ?? null,
    specifier: row.specifier ?? null,
    kit_token: row.kitToken ?? null,
    design_token: row.designToken ?? null,
    property: row.property ?? null,
    expected: row.expected ?? null,
    actual: row.actual ?? null,
    delta: row.delta ?? null,
  }
}

function missingRecords(round: Round): Record<string, Field>[] {
  const {coverage} = round
  const listed = (kind: string, nodes: readonly string[]) => nodes.map((node) => ({kind, node}))
  return [
    ...listed('missing', coverage.missing),
    ...listed('not_rendered', coverage.notRendered),
    ...listed('dupe', coverage.dupes),
    ...listed('gone', coverage.gone ?? []),
  ]
}

function regionRecords(round: Round): Record<string, Field>[] {
  const changed = round.progress?.changed ?? null
  if (changed === null) return []
  return changed.regions.flatMap((region) =>
    region.ids.map((entry) => ({
      x: region.box.x,
      y: region.box.y,
      w: region.box.w,
      h: region.box.h,
      id: entry.id,
      node: entry.node,
      name: entry.name,
      source: entry.source,
      overlap: entry.overlap,
      truncated: changed.truncated,
    })),
  )
}

function fomRecords(mapping: Mapping, design: Design): Record<string, Field>[] {
  const looks = Object.fromEntries(walkNodes(design.root, null, 0).map((fields) => [String(fields.node), fields]))
  return Object.entries(mapping).flatMap(([id, entry]) =>
    entry.nodes.map((fom) => ({
      ...looks[fom.nodeId],
      id,
      node: fom.nodeId,
      instance: fom.instance,
      confidence: fom.confidence,
      margin: fom.margin,
      mapped_round: fom.round,
    })),
  )
}

function walkNodes(node: DesignNode, within: string | null, depth: number): Record<string, Field>[] {
  return [nodeFields(node, within, depth), ...node.children.flatMap((child) => walkNodes(child, node.id, depth + 1))]
}

function nodeFields(node: DesignNode, within: string | null, depth: number): Record<string, Field> {
  return {
    node: node.id,
    name: node.figma?.name ?? null,
    type: node.figma?.type ?? node.kind.type,
    kind: node.kind.type,
    within,
    depth,
    x: node.box.x,
    y: node.box.y,
    w: node.box.w,
    h: node.box.h,
    component: node.figma?.component ?? null,
    implied: node.implied ?? false,
    ...textFields(node.kind),
    ...boxFields(node.kind),
  }
}

function textFields(kind: DesignNode['kind']): Record<string, Field> {
  const typography = kind.type === 'text' ? kind.typography : undefined
  return {
    text: kind.type === 'text' ? kind.text : null,
    font_family: typography?.family ?? null,
    font_weight: typography?.weight ?? null,
    font_size: typography?.size ?? null,
    line_height: typography?.lineHeight ?? null,
  }
}

function boxFields(kind: DesignNode['kind']): Record<string, Field> {
  if (kind.type !== 'box') return {fill: null, fill_kind: 'none', stroke: null, stroke_weight: null, radius: null}
  const paint = kind.paint
  return {
    fill: paint?.background ?? null,
    fill_kind: paint === undefined ? 'none' : paint.gradient === undefined ? 'solid' : 'gradient',
    stroke: kind.border?.color ?? null,
    stroke_weight: kind.border?.width ?? null,
    radius: kind.radius,
  }
}
