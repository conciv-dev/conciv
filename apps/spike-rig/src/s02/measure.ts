import {loadavg} from 'node:os'
import type {Page} from 'playwright'
import {
  clearCache,
  openTab,
  readFingerprint,
  readTaskMs,
  readWitness,
  settle,
  type HealthRecord,
  type Session,
  type Tab,
} from './browser.js'
import {analyseFrames, discriminating, encodeClasses, type Reference} from './frames.js'
import type {
  FrameSample,
  LoadKind,
  MainThreadSample,
  NavigationSample,
  NavigationStep,
  SiteMeasurement,
  SiteSpec,
  SiteStatus,
} from './model.js'
import {buildProbes, witnessScript, type WitnessFrame} from './probes.js'
import {endTrace, extensionMainThreadMs, startTrace} from './trace.js'

export type RunConfig = {
  coldLoads: number
  warmLoads: number
  cpuThrottle: number
  settleMs: number
  navigationSettleMs: number
  maxLoad: number
}

export type Rig = {withExtension: Session; without: Session}

type LoadRequest = {
  url: string
  kind: LoadKind
  witness?: string
  variantId?: string
  previousAppliedAtMs?: number | null
  steps?: NavigationStep[]
  trace?: boolean
}

type Cost = {taskMs: number; scriptMs: number}

type StepOutcome = {costs: (Cost | null)[]; failures: string[]}

type LoadResult = {
  cost: Cost
  frames: WitnessFrame[]
  report: HealthRecord | null
  steps: StepOutcome
}

const CALIBRATION_ATTEMPTS = 4
const REGISTRATION_PAUSE_MS = 400
const STEP_TIMEOUT_MS = 8000
const MAX_RECORDED_FAILURES = 6

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function performStep(page: Page, step: NavigationStep): Promise<void> {
  if ('click' in step) {
    await page.locator(step.click).first().click({timeout: STEP_TIMEOUT_MS})
    return
  }
  const field = page.locator(step.type).first()
  await field.fill(step.text, {timeout: STEP_TIMEOUT_MS})
  if (step.press !== undefined) await field.press(step.press, {timeout: STEP_TIMEOUT_MS})
}

async function traced<T>(tab: Tab, trace: boolean, work: () => Promise<T>): Promise<{value: T; scriptMs: number}> {
  if (trace) await startTrace(tab)
  const value = await work()
  const scriptMs = trace ? extensionMainThreadMs(await endTrace(tab)) : 0
  return {value, scriptMs}
}

async function runStep(
  tab: Tab,
  step: NavigationStep,
  index: number,
  config: RunConfig,
  trace: boolean,
): Promise<Cost | string> {
  const before = await readFingerprint(tab.page)
  const started = await readTaskMs(tab)
  const outcome = await traced(tab, trace, async () => {
    try {
      await performStep(tab.page, step)
    } catch (error) {
      return `step ${index} did not run: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`
    }
    await settle(tab.page, config.navigationSettleMs)
    return undefined
  })
  if (outcome.value !== undefined) return outcome.value
  const finished = await readTaskMs(tab)
  const after = await readFingerprint(tab.page)
  if (after === before) return `step ${index} changed neither the URL nor the DOM`
  return {taskMs: finished - started, scriptMs: outcome.scriptMs}
}

async function runSteps(
  tab: Tab,
  steps: readonly NavigationStep[],
  config: RunConfig,
  trace: boolean,
): Promise<StepOutcome> {
  const outcome: StepOutcome = {costs: [], failures: []}
  for (const [index, step] of steps.entries()) {
    const result = await runStep(tab, step, index, config, trace)
    if (typeof result === 'string') {
      outcome.costs.push(null)
      outcome.failures.push(result)
    } else {
      outcome.costs.push(result)
    }
  }
  return outcome
}

async function prepareCache(session: Session, config: RunConfig, request: LoadRequest): Promise<void> {
  const tab = await openTab(session, 1, undefined)
  try {
    if (request.kind === 'cold') {
      await clearCache(tab)
      return
    }
    await tab.page.goto(request.url, {waitUntil: 'load'})
    await settle(tab.page, config.settleMs)
  } finally {
    await tab.page.close()
  }
}

async function loadOnce(session: Session, config: RunConfig, request: LoadRequest): Promise<LoadResult> {
  await prepareCache(session, config, request)
  const tab = await openTab(session, config.cpuThrottle, request.witness)
  const trace = request.trace === true
  try {
    const loaded = await traced(tab, trace, async () => {
      await tab.page.goto(request.url, {waitUntil: 'load'})
      await settle(tab.page, config.settleMs)
    })
    const taskMs = await readTaskMs(tab)
    const frames = request.witness === undefined ? [] : await readWitness(tab.page)
    const report =
      request.variantId === undefined || session.control === undefined
        ? null
        : await session.control.awaitReport(request.variantId, request.previousAppliedAtMs ?? null)
    const steps = await runSteps(tab, request.steps ?? [], config, trace)
    return {cost: {taskMs, scriptMs: loaded.scriptMs}, frames, report, steps}
  } finally {
    await tab.page.close()
  }
}

function lastStates(frames: readonly WitnessFrame[]): (string | null)[] {
  return frames.at(-1)?.states ?? []
}

type Calibration = {reference: Reference; reason: string | undefined; probes: number; discriminating: number}

async function calibrate(rig: Rig, config: RunConfig, spec: SiteSpec, variantId: string): Promise<Calibration> {
  const probes = buildProbes(spec.overlay)
  const witness = witnessScript(probes)
  const original = await loadOnce(rig.without, config, {url: spec.url, kind: 'warm', witness})
  let replaced = await loadOnce(rig.withExtension, config, {url: spec.url, kind: 'warm', witness, variantId})
  for (let attempt = 1; replaced.report === null && attempt < CALIBRATION_ATTEMPTS; attempt++) {
    await pause(REGISTRATION_PAUSE_MS)
    replaced = await loadOnce(rig.withExtension, config, {url: spec.url, kind: 'warm', witness, variantId})
  }
  const reference = {original: lastStates(original.frames), replaced: lastStates(replaced.frames)}
  const count = discriminating(reference).length
  const reasons = [
    replaced.report === null ? 'extension-did-not-report' : undefined,
    probes.length === 0 ? 'no-probes' : undefined,
    count === 0 ? 'overlay-no-effect' : undefined,
  ].filter((reason) => reason !== undefined)
  return {reference, reason: reasons[0], probes: probes.length, discriminating: count}
}

function loadKinds(config: RunConfig): {kind: LoadKind; index: number}[] {
  return [
    ...Array.from({length: config.coldLoads}, (_value, index) => ({kind: 'cold' as const, index})),
    ...Array.from({length: config.warmLoads}, (_value, index) => ({kind: 'warm' as const, index})),
  ]
}

async function measureFlicker(
  rig: Rig,
  config: RunConfig,
  spec: SiteSpec,
  calibration: Calibration,
): Promise<FrameSample[]> {
  const witness = witnessScript(buildProbes(spec.overlay))
  const samples: FrameSample[] = []
  for (const {kind, index} of loadKinds(config)) {
    const result = await loadOnce(rig.withExtension, config, {url: spec.url, kind, witness})
    const analysis = analyseFrames(result.frames, calibration.reference)
    samples.push({
      load: kind,
      index,
      applied: analysis.applied,
      originalFrames: analysis.originalFrames,
      flickerMs: analysis.flickerMs,
      medianFrameMs: analysis.medianFrameMs,
      classes: encodeClasses(analysis.classes),
    })
  }
  return samples
}

type PerfOutcome = {mainThread: MainThreadSample[]; navigation: NavigationSample[]; failures: string[]}

function pairSteps(
  load: LoadKind,
  index: number,
  withSteps: StepOutcome,
  withoutSteps: StepOutcome,
): NavigationSample[] {
  return withSteps.costs.flatMap((withCost, step) => {
    const withoutCost = withoutSteps.costs[step]
    if (withCost === null || withoutCost === null || withoutCost === undefined) return []
    return [
      {
        load,
        index,
        step,
        withMs: withCost.taskMs,
        withoutMs: withoutCost.taskMs,
        addedMs: withCost.taskMs - withoutCost.taskMs,
        scriptMs: withCost.scriptMs,
      },
    ]
  })
}

type Pair = {withResult: LoadResult; withoutResult: LoadResult}

async function loadPair(
  rig: Rig,
  config: RunConfig,
  request: LoadRequest,
  withFirst: boolean,
  previousAppliedAtMs: number | null,
): Promise<Pair> {
  const withRequest = {...request, variantId: request.variantId, previousAppliedAtMs}
  const withoutRequest = {url: request.url, kind: request.kind, steps: request.steps, trace: true}
  if (withFirst) {
    const withResult = await loadOnce(rig.withExtension, config, withRequest)
    return {withResult, withoutResult: await loadOnce(rig.without, config, withoutRequest)}
  }
  const withoutResult = await loadOnce(rig.without, config, withoutRequest)
  return {withResult: await loadOnce(rig.withExtension, config, withRequest), withoutResult}
}

function mainThreadSample(kind: LoadKind, index: number, pair: Pair): MainThreadSample {
  const report = pair.withResult.report
  return {
    load: kind,
    index,
    withMs: pair.withResult.cost.taskMs,
    withoutMs: pair.withoutResult.cost.taskMs,
    addedMs: pair.withResult.cost.taskMs - pair.withoutResult.cost.taskMs,
    scriptMs: pair.withResult.cost.scriptMs,
    storageReadMs: report?.timing.storageReadMs ?? null,
    appliedAtMs: report?.timing.appliedAtMs ?? null,
    opStatuses: report?.health.map((entry) => `${entry.opId}:${entry.status}`) ?? [],
  }
}

async function measurePerformance(
  rig: Rig,
  config: RunConfig,
  spec: SiteSpec,
  variantId: string,
  loadAverages: number[],
): Promise<PerfOutcome> {
  const reapplies = spec.kind === 'spa' && spec.overlayKind === 'dom'
  const steps = reapplies ? spec.navigation : []
  const outcome: PerfOutcome = {
    mainThread: [],
    navigation: [],
    failures: reapplies && steps.length === 0 ? ['no-navigation-steps'] : [],
  }
  const baseline = await rig.withExtension.control?.awaitReport(variantId, -1)
  let previousAppliedAtMs: number | null = baseline?.timing.appliedAtMs ?? null
  for (const [position, {kind, index}] of loadKinds(config).entries()) {
    const request = {url: spec.url, kind, steps, variantId, trace: true}
    const pair = await loadPair(rig, config, request, position % 2 === 0, previousAppliedAtMs)
    previousAppliedAtMs = pair.withResult.report?.timing.appliedAtMs ?? previousAppliedAtMs
    outcome.mainThread.push(mainThreadSample(kind, index, pair))
    outcome.navigation.push(...pairSteps(kind, index, pair.withResult.steps, pair.withoutResult.steps))
    outcome.failures.push(...pair.withResult.steps.failures, ...pair.withoutResult.steps.failures)
    loadAverages.push(loadavg()[0] ?? 0)
  }
  return {...outcome, failures: [...new Set(outcome.failures)].slice(0, MAX_RECORDED_FAILURES)}
}

function statusFor(calibration: Calibration, loadAverages: readonly number[], maxLoad: number): SiteStatus {
  if (calibration.reason !== undefined) return {kind: 'UNDECIDED', reason: calibration.reason}
  const peak = Math.max(...loadAverages)
  if (peak >= maxLoad)
    return {kind: 'UNDECIDED', reason: `contention: 1-minute load average ${peak.toFixed(2)} >= ${maxLoad}`}
  return {kind: 'measured'}
}

function variantIdFor(spec: SiteSpec): string {
  return `s02-${spec.siteKey.replaceAll('.', '-')}`
}

function variantFor(spec: SiteSpec, match: string) {
  return {
    variantId: variantIdFor(spec),
    name: `S-02 ${spec.siteKey}`,
    enabled: true,
    match: [match],
    overlay: spec.overlay,
  }
}

export async function measureSite(
  rig: Rig,
  config: RunConfig,
  spec: SiteSpec,
  match: string,
): Promise<SiteMeasurement> {
  const control = rig.withExtension.control
  if (control === undefined) throw new Error('the with-extension session has no extension control')
  const variant = variantFor(spec, match)
  const loadAverages = [loadavg()[0] ?? 0]
  await control.putVariant(variant)
  try {
    const calibration = await calibrate(rig, config, spec, variant.variantId)
    loadAverages.push(loadavg()[0] ?? 0)
    const decided = calibration.reason === undefined
    const frames = decided ? await measureFlicker(rig, config, spec, calibration) : []
    loadAverages.push(loadavg()[0] ?? 0)
    const perf = decided
      ? await measurePerformance(rig, config, spec, variant.variantId, loadAverages)
      : {mainThread: [], navigation: [], failures: []}
    const start = loadAverages[0] ?? 0
    const end = loadavg()[0] ?? 0
    loadAverages.push(end)
    return {
      siteKey: spec.siteKey,
      kind: spec.kind,
      overlayKind: spec.overlayKind,
      verifiedAgainstLiveSite: spec.verifiedAgainstLiveSite,
      status: statusFor(calibration, loadAverages, config.maxLoad),
      loadAverage: {start, end},
      probes: calibration.probes,
      discriminatingProbes: calibration.discriminating,
      mainThread: perf.mainThread,
      frames,
      navigation: perf.navigation,
      navigationFailures: perf.failures,
    }
  } finally {
    await control.removeVariant(variant.variantId)
  }
}
