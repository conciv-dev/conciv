export * as RoundMachine from './round-machine.js'
import {groupBy} from 'es-toolkit'
import type {
  Broken,
  CheckReply,
  Counts,
  Coverage,
  Progress,
  ReflowWidth,
  Round,
  Row,
  TokenGroup,
  Verdict,
  Width,
} from '../model/check.js'
import {NOTHING_MEASURED} from '../model/check.js'
import type {Measured} from '../model/live.js'
import {pageRowCount, readVerdict, type Status} from './verdict-machine.js'

export const ROUTE_HINT =
  'pass route to design_get so the check measures the page you built, or open that page in the bound tab'

export type History = {
  readonly last: Round | undefined
  readonly previous: Round | undefined
  readonly settled: Round | undefined
}

export function nextRound(rounds: readonly Round[]): number {
  return (rounds.at(-1)?.round ?? 0) + 1
}

export function keptRounds(rounds: readonly Round[], limit: number): readonly Round[] {
  const recent = rounds.slice(-limit)
  const settled = rounds.findLast((round) => round.broken === null && round.unsettled === null)
  return settled === undefined || recent.includes(settled) ? recent : [settled, ...recent]
}

export function readHistory(rounds: readonly Round[]): History {
  const measured = rounds.filter((round) => round.broken === null)
  return {
    last: rounds.at(-1),
    previous: measured.at(-1),
    settled: measured.findLast((round) => round.unsettled === null),
  }
}

export type Exit =
  | {readonly type: 'thrown'}
  | {readonly type: 'blank'}
  | {readonly type: 'unchanged'; readonly round: Round}
  | {readonly type: 'continue'}

export function blank(measured: Measured): boolean {
  return measured.pageError !== null || measured.root.children.length === 0
}

export function earlyExit(input: {
  readonly measured: Measured
  readonly hash: string
  readonly history: History
  readonly streak: number
  readonly editedAgoMs: number
  readonly stallRounds: number
}): Exit {
  const {measured, history} = input
  const thrown = measured.thrown
  if (thrown !== null && (thrown.ago <= input.editedAgoMs || measured.root.children.length === 0))
    return {type: 'thrown'}
  if (blank(measured) && input.streak + 1 < input.stallRounds) return {type: 'blank'}
  const {previous, last} = history
  if (previous !== undefined && previous === last && previous.tree === input.hash)
    return {type: 'unchanged', round: previous}
  return {type: 'continue'}
}

export function unsettledReason(input: {
  readonly measured: Measured
  readonly rendered: number
  readonly settled: Round | undefined
  readonly routed: boolean
}): string | null {
  const {measured, rendered, settled} = input
  if (measured.pageError !== null) return `The page shows an error: ${measured.pageError}`
  if (rendered === 0)
    return `The page at ${measured.route} rendered no design nodes.${input.routed ? '' : ` ${ROUTE_HINT}`}`
  if (settled !== undefined && rendered < settled.coverage.rendered / 2)
    return `The page rendered ${rendered} design nodes, under half the ${settled.coverage.rendered} of round ${settled.round}.`
  return null
}

export function earlyUnsettledText(input: {
  readonly measured: Measured
  readonly rendered: number
  readonly routed: boolean
}): string {
  if (input.measured.pageError !== null)
    return `The page shows an error, so nothing was measured: ${input.measured.pageError}`
  const hint = input.rendered === 0 && !input.routed ? ` ${ROUTE_HINT}` : ''
  return `The page at ${input.measured.route} rendered ${input.rendered} design nodes, too few to measure; no round was written. If the next check is unsettled too, it returns the coverage and the rows of what did render.${hint}`
}

export function collapsed(measured: Measured, rendered: number, settled: Round | undefined): boolean {
  return measured.pageError === null && settled !== undefined && rendered < settled.coverage.rendered / 2
}

export function addCounts(
  counts: Counts,
  extra: {readonly reflow: number; readonly rows: number; readonly paint?: number},
): Counts {
  return {
    ...counts,
    reflow: counts.reflow + extra.reflow,
    rows: counts.rows + extra.rows,
    paint: counts.paint + (extra.paint ?? 0),
  }
}

export function assemble(input: {
  readonly round: number
  readonly frame: string
  readonly width: number
  readonly gateRows: readonly Row[]
  readonly componentRows: readonly Row[]
  readonly replaced: number
  readonly drift: number
  readonly slight: readonly Row[]
  readonly extraRows: readonly Row[]
  readonly imageRows: readonly Row[]
  readonly reflowRows: readonly Row[]
  readonly reflow: readonly ReflowWidth[]
  readonly widths: readonly Width[]
  readonly coverage: Coverage
  readonly counts: Counts
  readonly pixels: {readonly share: number} | null
  readonly progress: Progress | null
  readonly at: number
  readonly tree: string
  readonly unsettled: string | null
  readonly route: string
  readonly fontsWaitedMs: number | null
}): Omit<Round, 'verdict' | 'reasons'> {
  const pageRows = input.extraRows.filter((row) => row.kind === 'page')
  const otherExtras = input.extraRows.filter((row) => row.kind !== 'page')
  const rows = [
    ...pageRows,
    ...input.gateRows,
    ...otherExtras,
    ...input.imageRows,
    ...input.reflowRows,
    ...input.componentRows,
  ]
  const added = addCounts(input.counts, {
    reflow: input.extraRows.length + input.reflowRows.length,
    paint: input.imageRows.length - input.replaced,
    rows:
      input.extraRows.length +
      input.reflowRows.length +
      input.imageRows.length -
      input.replaced +
      input.componentRows.length,
  })
  return {
    round: input.round,
    frame: input.frame,
    width: input.width,
    rows,
    slight: input.slight,
    reflow: input.reflow,
    widths: input.widths,
    coverage: input.coverage,
    counts: {...added, drift: input.drift},
    pixels: input.pixels,
    progress: input.progress,
    at: input.at,
    tree: input.tree,
    unsettled: input.unsettled,
    broken: null,
    route: input.route,
    fontsWaitedMs: input.fontsWaitedMs,
  }
}

export function brokenRound(input: {
  readonly round: number
  readonly frame: string
  readonly width: number
  readonly broken: Broken
  readonly at: number
  readonly route: string | null
}): Round {
  return {
    round: input.round,
    frame: input.frame,
    width: input.width,
    rows: [],
    slight: [],
    reflow: [],
    widths: [],
    coverage: {nodes: 0, mapped: 0, rendered: 0, missing: [], notRendered: [], dupes: [], revoted: [], candidates: []},
    counts: NOTHING_MEASURED,
    pixels: null,
    progress: null,
    at: input.at,
    tree: '',
    verdict: 'broken',
    reasons: [],
    unsettled: null,
    broken: input.broken,
    route: input.route,
    fontsWaitedMs: null,
  }
}

export type Variant = {readonly width: number; readonly status: Status; readonly round: Round | undefined}

export function combineVariants(variants: readonly Variant[]): {
  readonly verdict: Verdict
  readonly reasons: readonly string[]
} {
  const verdicts = variants.map((variant) => variant.status.verdict)
  const verdict: Verdict = verdicts.every((each) => each === 'done')
    ? 'done'
    : verdicts.includes('not yet')
      ? 'not yet'
      : (verdicts.find((each) => each !== 'done') ?? 'not yet')
  return {
    verdict,
    reasons: variants.flatMap((variant) => variant.status.reasons.map((reason) => `at ${variant.width}: ${reason}`)),
  }
}

export function lowCoverage(status: Status, route: string, routed: boolean): string | null {
  const coverage = status.coverage
  if (status.verdict === 'done' || coverage === null) return null
  if (coverage.rendered >= coverage.nodes - coverage.rendered) return null
  return `The page at ${route} renders ${coverage.rendered} of ${coverage.nodes} design nodes.${routed ? '' : ` ${ROUTE_HINT}`}`
}

export function orderReasons(input: {
  readonly status: Status
  readonly route: string
  readonly routed: boolean
  readonly fontsWaitedMs: number | null
}): string[] {
  const {status} = input
  const pages = pageRowCount(status.rows)
  const lead = lowCoverage(status, input.route, input.routed)
  const late =
    input.fontsWaitedMs === null ? [] : [`fonts were still loading; measured after ${input.fontsWaitedMs} ms`]
  return [...status.reasons.slice(0, pages), ...(lead === null ? [] : [lead]), ...status.reasons.slice(pages), ...late]
}

export function groupTokens(rows: readonly Row[]): readonly (Row | TokenGroup)[] {
  const [tokened, plain] = [
    rows.filter((row) => row.magnitude === 'paint' && row.token !== undefined),
    rows.filter((row) => !(row.magnitude === 'paint' && row.token !== undefined)),
  ]
  const grouped = Object.values(groupBy(tokened, (row) => `${row.token ?? ''}|${row.kind}`)).map((group) => {
    const first = group[0]
    if (first === undefined || group.length === 1) return first
    return {
      token: first.token ?? '',
      text: `token ${first.token ?? ''} wrong on ${group.length} nodes: [${group.map((row) => row.node).join(', ')}] (${first.kind})`,
    }
  })
  return [...plain, ...grouped.flatMap((entry) => (entry === undefined ? [] : [entry]))]
}

export function filterNodes(rows: readonly Row[], nodes: readonly string[] | undefined): readonly Row[] {
  return nodes === undefined ? rows : rows.filter((row) => nodes.includes(row.node))
}

export type FrameReply =
  | {
      readonly type: 'round'
      readonly width: number
      readonly round: Round
      readonly status: Status
      readonly unchanged: boolean
    }
  | {readonly type: 'unsettled'; readonly width: number; readonly text: string; readonly route: string}
  | {readonly type: 'none'; readonly width: number; readonly text: string}

function noRound(width: number, verdict: 'not yet' | 'unsettled', text: string) {
  const status: Status = {verdict, reasons: [text], round: 0, rows: [], counts: null, coverage: null, progress: null}
  return {
    width,
    status,
    reply: {
      width,
      round: null,
      verdict,
      ...(verdict === 'unsettled' ? {unsettled: true as const} : {}),
      rows: [],
      coverage: null,
      counts: null,
      pixels: null,
    },
  }
}

export function shapeReply(input: {
  readonly frames: readonly FrameReply[]
  readonly routed: boolean
  readonly showProgress: boolean
  readonly nodes: readonly string[] | undefined
}): CheckReply {
  const shaped = input.frames.map((frame) => {
    if (frame.type === 'none') return noRound(frame.width, 'not yet', frame.text)
    if (frame.type === 'unsettled') return noRound(frame.width, 'unsettled', frame.text)
    const reasons = orderReasons({
      status: frame.status,
      route: frame.round.route ?? '/',
      routed: input.routed,
      fontsWaitedMs: frame.round.fontsWaitedMs,
    })
    const status = {...frame.status, reasons}
    return {
      width: frame.width,
      status,
      reply: {
        width: frame.width,
        round: frame.round.round,
        verdict: frame.status.verdict,
        ...(frame.unchanged ? {unchanged: true as const} : {}),
        ...(frame.round.unsettled === null ? {} : {unsettled: true as const}),
        rows: groupTokens(filterNodes(frame.round.rows, input.nodes)),
        coverage: frame.round.coverage,
        counts: frame.round.counts,
        pixels: frame.round.pixels,
        ...(input.showProgress ? {progress: frame.round.progress} : {}),
      },
    }
  })
  const only = shaped[0]
  const combined =
    shaped.length === 1 && only !== undefined
      ? {verdict: only.status.verdict, reasons: only.status.reasons}
      : combineVariants(shaped.map((entry) => ({width: entry.width, status: entry.status, round: undefined})))
  return {...combined, frames: shaped.map((entry) => entry.reply)}
}

export function mergeCoverage(
  coverage: Coverage,
  mapped: {
    readonly notRendered: readonly string[]
    readonly dupes: readonly string[]
    readonly revoted: Coverage['revoted']
    readonly candidates: Coverage['candidates']
  },
  unsettled: string | null,
): Coverage {
  return {
    ...coverage,
    notRendered: [...new Set([...coverage.notRendered, ...mapped.notRendered])],
    dupes: mapped.dupes,
    revoted: mapped.revoted,
    candidates: mapped.candidates,
    ...(unsettled === null ? {} : {gone: coverage.missing}),
  }
}

export function thrownLine(thrown: NonNullable<Measured['thrown']>): string {
  const at = thrown.frames[0]
  return at === undefined ? thrown.message : `${at.file}:${at.line}:${at.column}: ${thrown.message}`
}

type ExitMemory = {
  readonly rounds: readonly Round[]
  readonly ids: unknown
  readonly mapping: unknown
  readonly live: unknown
  readonly streak: number
}

export function brokenOutcome<M extends ExitMemory>(input: {
  readonly broken: Broken
  readonly memory: M
  readonly frame: {readonly key: string; readonly width: number}
  readonly design: {readonly root: Parameters<typeof readVerdict>[0]}
  readonly roundNumber: number
  readonly at: number
  readonly route: string | null
  readonly rules: Parameters<typeof readVerdict>[2]
}) {
  const {frame, memory} = input
  const round = brokenRound({
    round: input.roundNumber,
    frame: frame.key,
    width: frame.width,
    broken: input.broken,
    at: input.at,
    route: input.route,
  })
  const rounds = [...memory.rounds, round]
  return {
    check: {...memory, rounds},
    outcome: {
      type: 'round' as const,
      width: frame.width,
      round,
      status: readVerdict(input.design.root, rounds, input.rules),
    },
  }
}

export function exitOutcome<M extends ExitMemory>(input: {
  readonly exit: Exclude<Exit, {readonly type: 'continue'}>
  readonly measured: Measured
  readonly memory: M
  readonly frame: {readonly key: string; readonly width: number; readonly route: string | null}
  readonly design: {readonly root: Parameters<typeof readVerdict>[0]}
  readonly roundNumber: number
  readonly at: number
  readonly rules: Parameters<typeof readVerdict>[2]
}) {
  const {exit, measured, memory, frame, design, rules} = input
  if (exit.type === 'thrown') {
    const line = measured.thrown === null ? 'the page threw' : thrownLine(measured.thrown)
    return brokenOutcome({
      broken: {by: 'runtime', line},
      memory,
      frame,
      design,
      roundNumber: input.roundNumber,
      at: input.at,
      route: measured.route,
      rules,
    })
  }
  if (exit.type === 'blank')
    return {
      check: {...memory, streak: memory.streak + 1},
      outcome: {
        type: 'unsettled' as const,
        width: frame.width,
        route: measured.route,
        text: earlyUnsettledText({measured, rendered: 0, routed: frame.route !== null}),
      },
    }
  return {
    check: {...memory, streak: exit.round.unsettled === null ? 0 : memory.streak + 1},
    outcome: {
      type: 'unchanged' as const,
      width: frame.width,
      round: exit.round,
      status: readVerdict(design.root, memory.rounds, rules),
    },
  }
}
