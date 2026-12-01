import {
  CSS_ONLY_SHARE,
  DOM_FLICKER_MS,
  MAIN_THREAD_P95_MS,
  MAX_FRAME_INTERVAL_MS,
  SITES_REQUIRED,
  SITE_COUNT,
  SPA_REAPPLY_P95_MS,
  reappliesOnNavigation,
  type FrameSample,
  type MainThreadSample,
  type SiteMeasurement,
} from './model.js'
import {median, percentile, round} from './stats.js'

export type PredicateResult = {id: string; value: number | null; threshold: number; pass: boolean | 'UNDECIDED'}

export type Decision = PredicateResult & {reasons: string[]}

const REASONS = {
  traceMissing: 'trace-missing',
  overlayNotApplied: 'overlay-not-applied',
  shortSample: 'short-sample',
  lowCadence: 'low-cadence',
  sitesUndecided: 'sites-undecided',
  navigationFailed: 'navigation-failed',
  siteFailed: 'site-failed',
  incompleteRun: 'incomplete-run',
  noSites: 'no-sites',
  noSamples: 'no-samples',
}

type Verdict = 'pass' | 'fail' | 'unknown'

type Judged = {verdict: Verdict; issues: string[]}

function issueIf(condition: boolean, reason: string): string[] {
  return condition ? [reason] : []
}

function unique(reasons: readonly string[]): string[] {
  return [...new Set(reasons)]
}

function isDecided(site: SiteMeasurement): boolean {
  return site.status.kind === 'measured'
}

function judgeDecided(site: SiteMeasurement, judge: (site: SiteMeasurement) => Judged): Judged {
  return isDecided(site) ? judge(site) : {verdict: 'unknown', issues: []}
}

export function notAppliedLoads(site: SiteMeasurement): number {
  return site.mainThread.filter((sample) => sample.appliedAtMs === null).length
}

export function costSamples(site: SiteMeasurement): MainThreadSample[] {
  return site.mainThread.filter((sample) => sample.appliedAtMs !== null)
}

type Cost = {scriptMs: number | null; addedMs: number}

function withinBudget(samples: readonly Cost[], budgetMs: number): boolean | null {
  const scriptP95 = percentile(
    samples.flatMap((sample) => sample.scriptMs ?? []),
    0.95,
  )
  const addedMedian = median(samples.map((sample) => sample.addedMs))
  if (scriptP95 === null || addedMedian === null) return null
  return scriptP95 <= budgetMs && addedMedian <= budgetMs
}

function toVerdict(within: boolean | null): Verdict {
  if (within === null) return 'unknown'
  return within ? 'pass' : 'fail'
}

function judgeMainThread(site: SiteMeasurement): Judged {
  const issues = [
    ...issueIf(
      site.mainThread.some((sample) => sample.traceMissing),
      REASONS.traceMissing,
    ),
    ...issueIf(notAppliedLoads(site) > 0, REASONS.overlayNotApplied),
    ...issueIf(site.mainThread.length < site.configuredLoads, REASONS.shortSample),
  ]
  if (issues.length > 0) return {verdict: 'unknown', issues}
  return {verdict: toVerdict(withinBudget(costSamples(site), MAIN_THREAD_P95_MS)), issues}
}

function isLowCadence(sample: FrameSample): boolean {
  return sample.medianFrameMs === null || sample.medianFrameMs > MAX_FRAME_INTERVAL_MS
}

function judgeFlicker(site: SiteMeasurement): Judged {
  const applied = site.frames.filter((sample) => sample.applied)
  const issues = [
    ...issueIf(applied.length < site.configuredLoads, REASONS.shortSample),
    ...issueIf(applied.some(isLowCadence), REASONS.lowCadence),
  ]
  if (issues.length > 0) return {verdict: 'unknown', issues}
  const p95 = percentile(
    applied.map((sample) => sample.flickerMs),
    0.95,
  )
  if (p95 === null) return {verdict: 'unknown', issues: [REASONS.noSamples]}
  return {verdict: p95 <= DOM_FLICKER_MS ? 'pass' : 'fail', issues}
}

function undecided(id: string, threshold: number, reasons: readonly string[]): Decision {
  return {id, value: null, threshold, pass: 'UNDECIDED', reasons: [...reasons]}
}

function countPredicate(
  id: string,
  sites: readonly SiteMeasurement[],
  judge: (site: SiteMeasurement) => Judged,
): Decision {
  const judged = sites.map((site) => ({siteKey: site.siteKey, ...judgeDecided(site, judge)}))
  const issues = unique(judged.flatMap((entry) => entry.issues))
  if (issues.length > 0) {
    const failed = judged
      .filter((entry) => entry.verdict === 'fail')
      .map((entry) => `${REASONS.siteFailed}:${entry.siteKey}`)
    return undecided(id, SITES_REQUIRED, [...issues, ...failed])
  }
  const passing = judged.filter((entry) => entry.verdict === 'pass').length
  const unknown = judged.filter((entry) => entry.verdict === 'unknown').length
  if (passing >= SITES_REQUIRED) return {id, value: passing, threshold: SITES_REQUIRED, pass: true, reasons: []}
  if (passing + unknown < SITES_REQUIRED) {
    return {id, value: passing, threshold: SITES_REQUIRED, pass: false, reasons: []}
  }
  return undecided(id, SITES_REQUIRED, [REASONS.sitesUndecided])
}

function cssOnlyPredicate(sites: readonly SiteMeasurement[]): Decision {
  const id = 'css_only_zero_replaced_frames_share'
  const cssOnly = sites.filter((site) => site.overlayKind === 'css-only')
  const expected = cssOnly.reduce((total, site) => total + site.configuredLoads, 0)
  if (expected === 0) return undecided(id, CSS_ONLY_SHARE, [REASONS.noSites])
  const decided = cssOnly.filter(isDecided).flatMap((site) => site.frames.filter((sample) => sample.applied))
  if (decided.some(isLowCadence)) return undecided(id, CSS_ONLY_SHARE, [REASONS.lowCadence])
  const good = decided.filter((sample) => sample.originalFrames === 0).length
  const unknown = expected - decided.length
  const need = CSS_ONLY_SHARE * expected
  const share = round(good / expected, 4)
  if (good >= need) return {id, value: share, threshold: CSS_ONLY_SHARE, pass: true, reasons: []}
  if (good + unknown < need) return {id, value: share, threshold: CSS_ONLY_SHARE, pass: false, reasons: []}
  return undecided(id, CSS_ONLY_SHARE, [REASONS.sitesUndecided])
}

export function pooledReapplyP95(sites: readonly SiteMeasurement[]): number | null {
  return percentile(
    sites.filter(reappliesOnNavigation).flatMap((site) => site.navigation.flatMap((sample) => sample.scriptMs ?? [])),
    0.95,
  )
}

function navigationIssues(site: SiteMeasurement): string[] {
  return [
    ...issueIf(
      site.navigation.some((sample) => sample.traceMissing),
      REASONS.traceMissing,
    ),
    ...issueIf(
      notAppliedLoads(site) > 0 || site.navigation.some((sample) => !sample.applied),
      REASONS.overlayNotApplied,
    ),
    ...issueIf(site.navigation.length < site.configuredLoads * site.navigationSteps, REASONS.shortSample),
  ]
}

function spaPredicate(sites: readonly SiteMeasurement[]): Decision {
  const id = 'spa_reapply_p95_ms'
  const reapply = sites.filter(reappliesOnNavigation)
  const reasons = unique([
    ...issueIf(reapply.length === 0, REASONS.noSites),
    ...issueIf(!reapply.every(isDecided), REASONS.sitesUndecided),
    ...issueIf(
      reapply.some((site) => site.navigationFailures.length > 0),
      REASONS.navigationFailed,
    ),
    ...reapply.filter(isDecided).flatMap(navigationIssues),
  ])
  if (reasons.length > 0) return undecided(id, SPA_REAPPLY_P95_MS, reasons)
  const value = pooledReapplyP95(reapply)
  const within = withinBudget(
    reapply.flatMap((site) => site.navigation),
    SPA_REAPPLY_P95_MS,
  )
  if (value === null || within === null) return undecided(id, SPA_REAPPLY_P95_MS, [REASONS.noSamples])
  return {id, value: round(value, 3), threshold: SPA_REAPPLY_P95_MS, pass: within, reasons: []}
}

export function evaluatePredicates(sites: readonly SiteMeasurement[]): Decision[] {
  const all = [
    countPredicate('main_thread_p95_sites_within_16ms', sites, judgeMainThread),
    cssOnlyPredicate(sites),
    countPredicate('dom_flicker_sites_within_100ms', sites, judgeFlicker),
    spaPredicate(sites),
  ]
  if (sites.length === SITE_COUNT) return all
  return all.map((entry) => undecided(entry.id, entry.threshold, [REASONS.incompleteRun]))
}

export function schemaPredicates(decisions: readonly Decision[]): PredicateResult[] {
  return decisions.map(({id, value, threshold, pass}) => ({id, value, threshold, pass}))
}

export function decideExit(predicates: readonly PredicateResult[]): 'pass' | 'fail' | 'UNDECIDED' {
  const passes = predicates.map((predicate) => predicate.pass)
  if (passes.includes(false)) return 'fail'
  return passes.includes('UNDECIDED') ? 'UNDECIDED' : 'pass'
}
