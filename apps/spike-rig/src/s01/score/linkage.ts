import {MAX_RERUN_TURNS, MAX_VOIDED_PROMPTS} from './limits.js'
import {normaliseText, sha256, voidedClosure, type Corpus} from './corpus.js'
import type {RunLog} from './log.js'
import type {PinSlots} from './slots.js'

export type LinkageVerdict = 'pass' | 'fail' | 'UNDECIDED'
export type LinkageCheck = {id: string; verdict: LinkageVerdict; detail: string}

const NO_CORPUS = 'no corpus directory given (H-04)'

function check(id: string, problems: readonly string[], detail = ''): LinkageCheck {
  return problems.length === 0
    ? {id, verdict: 'pass', detail}
    : {id, verdict: 'fail', detail: problems.slice(0, 5).join('; ')}
}

function undecided(id: string, detail: string): LinkageCheck {
  return {id, verdict: 'UNDECIDED', detail}
}

function doctrineCheck(log: RunLog): LinkageCheck {
  const versions = [...new Set(log.pins.flatMap((pin) => pin.turns.map((turn) => turn.doctrineVersion)))].toSorted()
  return check(
    'doctrine-frozen',
    versions.length <= 1 ? [] : [`doctrineVersion takes ${versions.length} values: ${versions.join(', ')}`],
  )
}

function rerunCheck(pins: readonly PinSlots[]): LinkageCheck {
  return check(
    'rerun-cap',
    pins.filter((pin) => pin.rerunTurns > MAX_RERUN_TURNS).map((pin) => `${pin.pin} re-ran ${pin.rerunTurns} turns`),
  )
}

function promptHashCheck(log: RunLog, corpus: Corpus): LinkageCheck {
  const problems = log.pins.flatMap((pin) =>
    pin.turns.flatMap((turn) => {
      const prompt = corpus.prompts.find((entry) => entry.promptId === turn.promptId)
      if (prompt === undefined)
        return [`${pin.pin} ${turn.variantId} turn ${turn.turnIndex}: promptId ${turn.promptId} is not in the corpus`]
      const placed = prompt.variantId === turn.variantId && prompt.turnIndex === turn.turnIndex
      const hashed = sha256(prompt.text) === turn.promptSha256
      return [
        ...(placed ? [] : [`${pin.pin} ${turn.promptId}: logged at ${turn.variantId} turn ${turn.turnIndex}`]),
        ...(hashed ? [] : [`${pin.pin} ${turn.promptId}: promptSha256 differs from the locked text`]),
      ]
    }),
  )
  return check('prompt-hash', problems)
}

function lockCheck(log: RunLog, corpus: Corpus): LinkageCheck {
  const starts = log.pins.flatMap((pin) => pin.turns.map((turn) => Date.parse(turn.startedAt)))
  const lockedAt = Date.parse(corpus.lockedAt)
  return check('lock-before-run', [
    ...(corpus.lockHashMatches ? [] : ['LOCK.json corpusSha256 differs from the corpus file']),
    ...(starts.some((start) => start <= lockedAt) ? ['a turn started at or before lockedAt'] : []),
  ])
}

function smokeCheck(log: RunLog, corpus: Corpus): LinkageCheck {
  const smokeHashes = new Set(corpus.smoke.map((prompt) => sha256(prompt.text)))
  const corpusTexts = new Set(corpus.prompts.map((prompt) => normaliseText(prompt.text)))
  return check('smoke-disjoint', [
    ...corpus.smoke
      .filter((prompt) => corpusTexts.has(normaliseText(prompt.text)))
      .map((prompt) => `smoke ${prompt.promptId} text is in the corpus`),
    ...log.pins.flatMap((pin) =>
      pin.turns
        .filter((turn) => smokeHashes.has(turn.promptSha256))
        .map((turn) => `${pin.pin} scored a smoke prompt at ${turn.variantId} turn ${turn.turnIndex}`),
    ),
  ])
}

function voidedCheck(corpus: Corpus): LinkageCheck {
  const total = voidedClosure(corpus).size
  return total > MAX_VOIDED_PROMPTS
    ? undecided('voided-cap', `corpus-defect: ${total} prompts voided, at most ${MAX_VOIDED_PROMPTS} allowed`)
    : check('voided-cap', [])
}

export function checkLinkage(log: RunLog, pins: readonly PinSlots[], corpus: Corpus | undefined): LinkageCheck[] {
  const own = [doctrineCheck(log), rerunCheck(pins)]
  if (corpus === undefined) {
    return [
      ...own,
      ...['prompt-hash', 'lock-before-run', 'smoke-disjoint', 'voided-cap'].map((id) => undecided(id, NO_CORPUS)),
    ]
  }
  return [...own, promptHashCheck(log, corpus), lockCheck(log, corpus), smokeCheck(log, corpus), voidedCheck(corpus)]
}

export function linkageOutcome(checks: readonly LinkageCheck[]): LinkageVerdict {
  if (checks.some((entry) => entry.verdict === 'fail')) return 'fail'
  return checks.some((entry) => entry.verdict === 'UNDECIDED') ? 'UNDECIDED' : 'pass'
}
