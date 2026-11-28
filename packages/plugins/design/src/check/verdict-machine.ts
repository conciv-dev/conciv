export * as VerdictMachine from './verdict-machine.js'
import type {DesignNode} from '../model/design.js'
import type {Counts, Coverage, Progress, Round, Row, Verdict} from '../model/check.js'
import {walkTree} from '../model/tree-machine.js'
import type {Tolerances} from '../tolerances.js'

export type Status = {
  readonly verdict: Verdict
  readonly reasons: readonly string[]
  readonly round: number
  readonly rows: readonly Row[]
  readonly counts: Counts | null
  readonly coverage: Coverage | null
  readonly progress: Progress | null
}

const BROKEN_RULES = {
  compile: 'fix the compile error first; nothing else was measured',
  runtime: 'fix the runtime error first; nothing else was measured',
}

export const WRAP_RULE =
  'When a text breaks its lines unlike the frame, match its box width, font family, size, weight and letter-spacing to the design; never bend letter-spacing, width or the font off the design to move a word, because a break that differs by under a quarter em at the line end is the browser measuring the font unlike Figma and is not told.'

export function readVerdict(root: DesignNode, rounds: readonly Round[], rules: Tolerances): Status {
  const last = rounds.at(-1)
  if (last === undefined)
    return {
      verdict: 'not yet',
      reasons: ['No round yet: call design_check first.'],
      round: 0,
      rows: [],
      counts: null,
      coverage: null,
      progress: null,
    }
  const shown = {
    round: last.round,
    rows: last.rows,
    counts: last.counts,
    coverage: last.coverage,
    progress: last.progress,
  }
  if (last.broken !== null)
    return {verdict: 'broken', reasons: [last.broken.line, BROKEN_RULES[last.broken.by]], ...shown}
  if (last.unsettled !== null) {
    const {rendered, nodes} = last.coverage
    const told = `the page renders ${rendered} of ${nodes} nodes; the missing ones are listed in coverage.missing`
    return {verdict: 'unsettled', reasons: [last.unsettled, told], ...shown}
  }
  const reasons = readReasons(last, required(root), rules)
  if (reasons.length === 0) return {verdict: 'done', reasons, ...shown}
  const settled = rounds.filter((round) => round.unsettled === null && round.broken === null)
  return {verdict: stalled(settled, rules.stallRounds) ? 'stalled' : 'not yet', reasons, ...shown}
}

function required(root: DesignNode): Readonly<Record<string, string>> {
  return Object.fromEntries(
    walkTree(root).flatMap(({node, parent}) => {
      const box = node.figma?.box ?? node.box
      const decoration = node.gate?.kind === 'decoration'
      const line = node.gate?.kind === 'line'
      const empty = !line && (box.w <= 0 || box.h <= 0)
      return decoration || empty || drawsNothing(node) ? [] : [[node.id, placed(node, parent)] as const]
    }),
  )
}

function drawsNothing(node: DesignNode): boolean {
  if (node.kind.type !== 'box' || node.children.length === 0) return false
  const {strokes, effects} = node.figma?.fields ?? {}
  const listed = (value: readonly unknown[] | undefined) => value !== undefined && value.length > 0
  return node.kind.paint === undefined && node.kind.border === null && !listed(strokes) && !listed(effects)
}

function nodeName(node: DesignNode): string {
  if (node.implied === true) return 'implied group'
  const name = node.figma?.name ?? node.kind.type
  return node.kind.type === 'text' ? `${name} "${node.kind.text}"` : name
}

function placed(node: DesignNode, parent: DesignNode | null): string {
  const own = `${node.id} ${nodeName(node)}${node.implied === true ? ' (build it as a container)' : ''}`
  return parent === null ? own : `${own} under ${parent.id} ${nodeName(parent)}`
}

function readReasons(round: Round, labels: Readonly<Record<string, string>>, rules: Tolerances): string[] {
  const {much, noticeably, pins, other} = round.counts
  const shown = rules.reasonsListed
  const missing = round.coverage.missing.flatMap((node) => {
    const label = labels[node]
    return label === undefined ? [] : [label]
  })
  const reflow = round.rows.filter((row) => row.magnitude === 'reflow')
  const paint = round.rows.filter((row) => row.magnitude === 'paint' && row.kind !== 'font family')
  const named = round.rows.filter((row) => row.magnitude === 'component')
  return [
    ...round.rows.filter((row) => row.kind === 'page').map((row) => `${row.text}.`),
    ...(much + noticeably + pins + other > 0
      ? [
          `${much} rows differ much, ${noticeably} noticeably, ${pins} pin a px size and ${other} differ otherwise; all four must be 0.`,
        ]
      : []),
    ...(paint.length > 0
      ? [
          `${paint.length} paint rows are left (fill, text color, font, line height, radius, border or opacity unlike the design); all must be 0, font family rows only report.`,
        ]
      : []),
    ...(named.length > 0
      ? [
          `${named.length} component rows are left: ${named
            .slice(0, shown)
            .map((row) => `${row.node} is ${row.component ?? ''}`)
            .join(', ')}; render each with its component.`,
        ]
      : []),
    ...(missing.length > 0
      ? [`${missing.length} required nodes are not rendered: ${missing.slice(0, shown).join('; ')}.`]
      : []),
    ...(reflow.some((row) => row.width === undefined) ? [WRAP_RULE] : []),
    ...(reflow.length > 0
      ? [
          `${reflow.length} reflow rows are left: ${reflow
            .slice(0, shown)
            .map((row) => `${row.node} at ${row.width ?? 'the design width'} wide`)
            .join(', ')}.`,
        ]
      : []),
  ]
}

function stalled(rounds: readonly Round[], stallRounds: number): boolean {
  const recent = rounds.slice(-(stallRounds + 1)).map((round) => round.counts)
  const first = recent[0]
  return (
    first !== undefined &&
    first.much > 0 &&
    recent.length === stallRounds + 1 &&
    recent.every((counts, index) => {
      const before = recent[index - 1]
      return before === undefined || (counts.much >= before.much && counts.rows >= before.rows)
    })
  )
}

export function pageRowCount(rows: readonly Row[]): number {
  return rows.filter((row) => row.kind === 'page').length
}
