import type {Decision} from './bounds.js'
import type {LinkageVerdict} from './linkage.js'
import type {PinScore} from './score-pin.js'

export type Exit = {verdict: Decision; reasons: string[]; pin: string | undefined}

const LINKAGE_REASON = 'corpus linkage (H-04)'

function isCompleteOrder(order: readonly string[], scores: readonly PinScore[]): boolean {
  const known = scores.map((score) => score.pin).toSorted()
  return order.length === known.length && [...order].toSorted().every((pin, index) => pin === known[index])
}

function readPinExit(score: PinScore | undefined, linkage: LinkageVerdict): Exit | undefined {
  if (score === undefined || score.acVerdict === 'fail') return undefined
  const linked = linkage === 'pass' ? [] : [LINKAGE_REASON]
  if (score.acVerdict === 'UNDECIDED') {
    return {verdict: 'UNDECIDED', reasons: [`(a) to (c) on ${score.pin}`, ...linked], pin: score.pin}
  }
  const own = score.result.exit
  return {
    verdict: linkage === 'pass' ? own : 'UNDECIDED',
    reasons: own === 'UNDECIDED' ? [`(d) or (e) on ${score.pin}`, ...linked] : linked,
    pin: score.pin,
  }
}

export function selectExit(order: readonly string[], scores: readonly PinScore[], linkage: LinkageVerdict): Exit {
  if (!isCompleteOrder(order, scores))
    return {verdict: 'UNDECIDED', reasons: ['cost order of the pins'], pin: undefined}
  const exits = order.map((pin) =>
    readPinExit(
      scores.find((entry) => entry.pin === pin),
      linkage,
    ),
  )
  const first = exits.find((exit) => exit !== undefined)
  if (first !== undefined) return first
  return {
    verdict: linkage === 'pass' ? 'fail' : 'UNDECIDED',
    reasons: linkage === 'pass' ? [] : [LINKAGE_REASON],
    pin: order[0],
  }
}
