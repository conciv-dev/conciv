import {costSamples, notAppliedLoads, pooledReapplyP95, type Decision} from './evaluate.js'
import type {SiteMeasurement} from './model.js'
import {median, percentile, round, summarise} from './stats.js'

function rounded(value: number | null): number | null {
  return value === null ? null : round(value, 3)
}

function summariseSite(site: SiteMeasurement) {
  const applied = site.frames.filter((sample) => sample.applied)
  const costs = costSamples(site)
  const added = summarise(costs.map((sample) => sample.addedMs))
  const script = summarise(costs.flatMap((sample) => sample.scriptMs ?? []))
  const storage = summarise(costs.flatMap((sample) => sample.storageReadMs ?? []))
  const reapply = summarise(site.navigation.flatMap((sample) => sample.scriptMs ?? []))
  const reapplyDiff = summarise(site.navigation.map((sample) => sample.addedMs))
  return {
    siteKey: site.siteKey,
    kind: site.kind,
    overlayKind: site.overlayKind,
    verifiedAgainstLiveSite: site.verifiedAgainstLiveSite,
    status: site.status,
    loadAverage: site.loadAverage,
    probes: {total: site.probes, discriminating: site.discriminatingProbes},
    configuredLoads: site.configuredLoads,
    notApplied: notAppliedLoads(site),
    reapplyNotApplied: site.navigation.filter((sample) => !sample.applied).length,
    traceMissing:
      site.mainThread.filter((sample) => sample.traceMissing).length +
      site.navigation.filter((sample) => sample.traceMissing).length,
    extensionScriptMs: {n: script.n, p50: rounded(script.p50), p95: rounded(script.p95)},
    addedMainThreadMs: {n: added.n, p50: rounded(added.p50), p95: rounded(added.p95)},
    medianMainThreadMs: {
      withExtension: rounded(median(site.mainThread.map((sample) => sample.withMs))),
      without: rounded(median(site.mainThread.map((sample) => sample.withoutMs))),
    },
    frames: {
      loads: site.frames.length,
      applied: applied.length,
      zeroOriginalFrames: applied.filter((sample) => sample.originalFrames === 0).length,
      flickerMsP95: rounded(
        percentile(
          applied.map((sample) => sample.flickerMs),
          0.95,
        ),
      ),
      medianFrameMs: rounded(median(site.frames.flatMap((sample) => sample.medianFrameMs ?? []))),
    },
    storageReadMs: {n: storage.n, p50: rounded(storage.p50), p95: rounded(storage.p95)},
    spaReapplyScriptMs: {n: reapply.n, p50: rounded(reapply.p50), p95: rounded(reapply.p95)},
    spaReapplyAddedMs: {n: reapplyDiff.n, p50: rounded(reapplyDiff.p50), p95: rounded(reapplyDiff.p95)},
    navigationFailures: site.navigationFailures,
  }
}

export type LoadCounts = {coldLoads: number; warmLoads: number}

export function buildSummary(
  sites: readonly SiteMeasurement[],
  label: string,
  predicates: readonly Decision[],
  limits: LoadCounts,
) {
  return {
    label,
    limits,
    sites: sites.map(summariseSite),
    pooledSpaReapplyP95Ms: rounded(pooledReapplyP95(sites)),
    predicates,
  }
}
