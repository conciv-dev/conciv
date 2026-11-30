import {
  COLD_LOADS,
  CSS_ONLY_SHARE,
  DOM_FLICKER_MS,
  MAIN_THREAD_P95_MS,
  SITES_REQUIRED,
  SITE_COUNT,
  SPA_REAPPLY_P95_MS,
  WARM_LOADS,
  type SiteMeasurement,
} from './model.js'
import {median, percentile, round} from './stats.js'

export type PredicateResult = {id: string; value: number | null; threshold: number; pass: boolean | 'UNDECIDED'}

const LOADS_PER_SITE = COLD_LOADS + WARM_LOADS

type Verdict = 'pass' | 'fail' | 'unknown'

function isDecided(site: SiteMeasurement): boolean {
  return site.status.kind === 'measured'
}

function countVerdicts(sites: readonly SiteMeasurement[], judge: (site: SiteMeasurement) => Verdict): Verdict[] {
  return sites.map((site) => (isDecided(site) ? judge(site) : 'unknown'))
}

type Cost = {scriptMs: number; addedMs: number}

function withinBudget(samples: readonly Cost[], budgetMs: number): boolean | null {
  const scriptP95 = percentile(
    samples.map((sample) => sample.scriptMs),
    0.95,
  )
  const addedMedian = median(samples.map((sample) => sample.addedMs))
  if (scriptP95 === null || addedMedian === null) return null
  return scriptP95 <= budgetMs && addedMedian <= budgetMs
}

function judgeMainThread(site: SiteMeasurement): Verdict {
  if (site.mainThread.length < LOADS_PER_SITE) return 'unknown'
  const within = withinBudget(site.mainThread, MAIN_THREAD_P95_MS)
  if (within === null) return 'unknown'
  return within ? 'pass' : 'fail'
}

function judgeFlicker(site: SiteMeasurement): Verdict {
  const applied = site.frames.filter((sample) => sample.applied)
  if (applied.length === 0) return 'unknown'
  const p95 = percentile(
    applied.map((sample) => sample.flickerMs),
    0.95,
  )
  if (p95 === null) return 'unknown'
  return p95 <= DOM_FLICKER_MS ? 'pass' : 'fail'
}

function countPredicate(id: string, verdicts: readonly Verdict[], missing: number): PredicateResult {
  const passing = verdicts.filter((verdict) => verdict === 'pass').length
  const unknown = verdicts.filter((verdict) => verdict === 'unknown').length + missing
  if (passing >= SITES_REQUIRED) return {id, value: passing, threshold: SITES_REQUIRED, pass: true}
  if (passing + unknown < SITES_REQUIRED) return {id, value: passing, threshold: SITES_REQUIRED, pass: false}
  return {id, value: null, threshold: SITES_REQUIRED, pass: 'UNDECIDED'}
}

function cssOnlyPredicate(sites: readonly SiteMeasurement[]): PredicateResult {
  const id = 'css_only_zero_replaced_frames_share'
  const cssOnly = sites.filter((site) => site.overlayKind === 'css-only')
  const expected = cssOnly.length * LOADS_PER_SITE
  const decided = cssOnly.filter(isDecided).flatMap((site) => site.frames.filter((sample) => sample.applied))
  const good = decided.filter((sample) => sample.originalFrames === 0).length
  const unknown = expected - decided.length
  const need = CSS_ONLY_SHARE * expected
  const share = round(good / expected, 4)
  if (expected === 0) return {id, value: null, threshold: CSS_ONLY_SHARE, pass: 'UNDECIDED'}
  if (good >= need) return {id, value: share, threshold: CSS_ONLY_SHARE, pass: true}
  if (good + unknown < need) return {id, value: share, threshold: CSS_ONLY_SHARE, pass: false}
  return {id, value: null, threshold: CSS_ONLY_SHARE, pass: 'UNDECIDED'}
}

function isReapplySite(site: SiteMeasurement): boolean {
  return site.kind === 'spa' && site.overlayKind === 'dom'
}

export function pooledReapplyP95(sites: readonly SiteMeasurement[]): number | null {
  return percentile(
    sites.filter(isReapplySite).flatMap((site) => site.navigation.map((sample) => sample.scriptMs)),
    0.95,
  )
}

function spaPredicate(sites: readonly SiteMeasurement[]): PredicateResult {
  const id = 'spa_reapply_p95_ms'
  const reapply = sites.filter(isReapplySite)
  const broken = reapply.some((site) => !isDecided(site) || site.navigationFailures.length > 0)
  const value = pooledReapplyP95(reapply)
  const within = withinBudget(
    reapply.flatMap((site) => site.navigation),
    SPA_REAPPLY_P95_MS,
  )
  if (broken || value === null || within === null) {
    return {id, value: null, threshold: SPA_REAPPLY_P95_MS, pass: 'UNDECIDED'}
  }
  return {id, value: round(value, 3), threshold: SPA_REAPPLY_P95_MS, pass: within}
}

export function evaluatePredicates(sites: readonly SiteMeasurement[]): PredicateResult[] {
  const complete = sites.length === SITE_COUNT
  const missing = Math.max(0, SITE_COUNT - sites.length)
  const all: PredicateResult[] = [
    countPredicate('main_thread_p95_sites_within_16ms', countVerdicts(sites, judgeMainThread), missing),
    cssOnlyPredicate(sites),
    countPredicate('dom_flicker_sites_within_100ms', countVerdicts(sites, judgeFlicker), missing),
    spaPredicate(sites),
  ]
  if (complete) return all
  return all.map((entry) => ({...entry, value: null, pass: 'UNDECIDED'}))
}

export function decideExit(predicates: readonly PredicateResult[]): 'pass' | 'fail' | 'UNDECIDED' {
  const passes = predicates.map((predicate) => predicate.pass)
  if (passes.includes(false)) return 'fail'
  return passes.includes('UNDECIDED') ? 'UNDECIDED' : 'pass'
}
