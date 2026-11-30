import {DISCARD_CASES} from './model.js'
import type {DiscardRecord, StepRecord} from './records.js'

export type PredicateResult = {id: string; value: number | null; threshold: number; pass: boolean | 'UNDECIDED'}

const STEPS_REQUIRED = 90

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0)
}

function share(numerator: number, denominator: number): number | null {
  return denominator === 0 ? null : numerator / denominator
}

function shareAtLeast(id: string, value: number | null, threshold: number): PredicateResult {
  return {id, value, threshold, pass: value === null ? 'UNDECIDED' : value >= threshold}
}

export function scoreRun(steps: readonly StepRecord[], discards: readonly DiscardRecord[]): PredicateResult[] {
  const refusals = sum(steps.map((step) => step.refusals + (step.error === null ? 0 : 1)))
  const untouchedTotal = sum(steps.map((step) => step.untouched.total))
  const untouchedMapped = sum(steps.map((step) => step.untouched.mapped))
  const sectionTotal = sum(steps.map((step) => step.sections.total + step.sections.stray))
  const sectionMatching = sum(steps.map((step) => step.sections.matching))
  const tscClean = steps.filter((step) => step.tsc.exitCode === 0 && step.error === null).length
  const byteEqual = discards.filter((discard) => discard.byteEqual && discard.error === null).length
  return [
    {id: 'mapping_integrity_or_invalid_candidate_outcomes', value: refusals, threshold: 0, pass: refusals === 0},
    shareAtLeast('untouched_ops_mapped_share', share(untouchedMapped, untouchedTotal), 1),
    shareAtLeast('sections_matching_share', share(sectionMatching, sectionTotal), 0.95),
    {id: 'tsc_clean_steps', value: tscClean, threshold: STEPS_REQUIRED, pass: tscClean >= STEPS_REQUIRED},
    {id: 'discard_cases_byte_equal', value: byteEqual, threshold: DISCARD_CASES, pass: byteEqual >= DISCARD_CASES},
  ]
}

export function decideExit(predicates: readonly PredicateResult[]): 'pass' | 'fail' | 'UNDECIDED' {
  const passes = predicates.map((predicate) => predicate.pass)
  if (passes.includes(false)) return 'fail'
  return passes.includes('UNDECIDED') ? 'UNDECIDED' : 'pass'
}

export type RunSummary = {
  steps: number
  discards: number
  deletionsRefusedAsWholeMaps: number
  anchorCopiesMax: number
  affirmationRequests: number
  probeMismatches: number
  restoreAloneByteEqual: number
  fallbackUsed: number
  fallbackByteEqual: number
  suppliedCompleteMap: number
  suppliedAffirmations: number
  carriedByNaplEntries: number
  untouchedBlameOk: number
  untouchedAttributionOk: number
  untouchedTotal: number
}

export function summarise(steps: readonly StepRecord[], discards: readonly DiscardRecord[]): RunSummary {
  return {
    steps: steps.length,
    discards: discards.length,
    deletionsRefusedAsWholeMaps: steps.filter((step) => step.natural !== null && step.natural.exitCode !== 0).length,
    anchorCopiesMax: Math.max(0, ...steps.map((step) => step.sections.anchorCopies)),
    affirmationRequests: steps.filter((step) => step.probe.outcome === 'invalid-candidate' && step.probe.matches)
      .length,
    probeMismatches: steps.filter((step) => !step.probe.matches).length,
    restoreAloneByteEqual: discards.filter((d) => d.overlayEqualAfterRestore && d.promptEqualAfterRestore).length,
    fallbackUsed: discards.filter((d) => d.fallbackUsed).length,
    fallbackByteEqual: discards.filter((d) => d.fallbackUsed && d.byteEqual).length,
    suppliedCompleteMap: steps.filter((step) => step.supplied === 'complete-map').length,
    suppliedAffirmations: steps.filter((step) => step.supplied === 'affirmations').length,
    carriedByNaplEntries: sum(steps.map((step) => step.carriedByNapl)),
    untouchedBlameOk: sum(steps.map((step) => step.untouched.blameOk)),
    untouchedAttributionOk: sum(steps.map((step) => step.untouched.attributionOk)),
    untouchedTotal: sum(steps.map((step) => step.untouched.total)),
  }
}
