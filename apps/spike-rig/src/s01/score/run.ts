import {existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync} from 'node:fs'
import {join, resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import type {Decision} from './bounds.js'
import {selectExit} from './exit.js'
import {packetItems, planPin, type PinPlan} from './items.js'
import {linkageOutcome, type LinkageCheck} from './linkage.js'
import {measureRebase, SNAPSHOT_FILE, type MeasureOutcome} from './measure.js'
import {findLeaks, writePackets, type PacketImages} from './packets.js'
import {prepareRun, type Prepared} from './prepare.js'
import {judgePinD, type Measurement} from './rebase.js'
import {openRenderer, type Renderer} from './render.js'
import {readSheets} from './sheets.js'
import {measureReliability, scorePin, type DRead, type PinResult, type PinScore, type Raters} from './score-pin.js'
import type {Pair} from './agreement.js'

export type ScoreArgs = {
  runDir: string
  cheapestFirst: readonly string[]
  corpusDir?: string | undefined
  sheetsDir?: string | undefined
  variantsPath?: string | undefined
}

export type ScoreOutcome = {code: 0 | 1 | 2 | 3 | 4; text: string}

const SCORE_DIR = 'score'
const RESULT_FILE = 'result.json'
const STAGING_PREFIX = '.score-staging-'

function write(path: string, value: unknown): void {
  mkdirSync(join(path, '..'), {recursive: true})
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`)
}

async function tryOpenRenderer(): Promise<Renderer | undefined> {
  try {
    return await openRenderer()
  } catch {
    return undefined
  }
}

function listItemIds(plans: readonly PinPlan[]): string[] {
  return plans.flatMap((plan) => [
    ...plan.c.flatMap((entry) => (entry.kind === 'rated' ? [entry.itemId] : [])),
    ...plan.e.flatMap((entry) => (entry.kind === 'rated' ? [entry.itemId] : [])),
  ])
}

function readRaters(plans: readonly PinPlan[], sheetsDir: string | undefined): Raters {
  const read = readSheets(sheetsDir, listItemIds(plans))
  if (!read.ok) return {ok: false, reason: read.reason}
  const pairs = (kinds: 'c' | 'e'): Pair[] =>
    plans.flatMap((plan) =>
      (kinds === 'c' ? plan.c : plan.e).flatMap((entry) => {
        if (entry.kind !== 'rated') return []
        const first = read.sheets.R1.get(entry.itemId)
        const second = read.sheets.R2.get(entry.itemId)
        return first === undefined || second === undefined ? [] : [{first: first.score, second: second.score}]
      }),
    )
  return {ok: true, sheets: read.sheets, reliability: measureReliability(pairs('c'), pairs('e'))}
}

const MEASURE_LANES = 6

async function measureAll(
  renderer: Renderer | undefined,
  runDir: string,
  prepared: Prepared,
): Promise<MeasureOutcome[]> {
  if (renderer === undefined) return []
  const records = prepared.log.pins.flatMap((pin) => pin.rebases)
  const outcomes: (MeasureOutcome | undefined)[] = records.map(() => undefined)
  let next = 0
  const lane = async (): Promise<void> => {
    while (next < records.length) {
      const index = next
      next += 1
      const record = records[index]
      if (record !== undefined) outcomes[index] = await measureRebase(renderer, runDir, record, prepared.variants)
    }
  }
  await Promise.all(Array.from({length: Math.min(MEASURE_LANES, records.length)}, lane))
  return outcomes.flatMap((outcome) => (outcome === undefined ? [] : [outcome]))
}

function sortedMeasurements(outcomes: readonly MeasureOutcome[]): Measurement[] {
  return outcomes
    .flatMap((outcome) => (outcome.measurement === undefined ? [] : [outcome.measurement]))
    .toSorted((a, b) => `${a.pin}|${a.variantId}|${a.siteKey}`.localeCompare(`${b.pin}|${b.variantId}|${b.siteKey}`))
}

function readD(
  pin: string,
  renderer: Renderer | undefined,
  prepared: Prepared,
  records: readonly Measurement[],
): DRead {
  if (renderer === undefined && prepared.log.pins.some((entry) => entry.pin === pin && entry.rebases.length > 0)) {
    return {ok: false, reason: 'the browser could not start'}
  }
  return {
    ok: true,
    judgement: judgePinD(
      prepared.variants,
      records.filter((record) => record.pin === pin),
    ),
  }
}

async function renderImages(
  renderer: Renderer | undefined,
  runDir: string,
  siteKeys: readonly string[],
): Promise<PacketImages> {
  const images = new Map<string, Uint8Array>()
  if (renderer === undefined) return images
  for (const siteKey of siteKeys) {
    const snapshot = join(runDir, 'captures', siteKey, SNAPSHOT_FILE)
    if (existsSync(snapshot)) images.set(siteKey, await renderer.render(pathToFileURL(snapshot).href, undefined))
  }
  return images
}

function imageSites(prepared: Prepared, plans: readonly PinPlan[]): string[] {
  const corpus = prepared.corpus
  if (corpus === undefined) return []
  return [
    ...new Set(packetItems(corpus, plans).flatMap((item) => (item.kind === 'c' ? [item.siteKey] : []))),
  ].toSorted()
}

function line(score: PinScore): string {
  const cells = score.result.predicates.map((entry) => `${entry.id.split('_')[0]}=${String(entry.pass)}`)
  return `${score.pin} exit ${score.result.exit} ${cells.join(' ')}`
}

function render(
  scores: readonly PinScore[],
  exit: {verdict: Decision; reasons: string[]},
  problems: readonly string[],
): string {
  const label = exit.verdict === 'UNDECIDED' ? `UNDECIDED: ${exit.reasons.join(', ')}` : exit.verdict.toUpperCase()
  return [...scores.map(line), ...problems, `verdict: ${label}`].join('\n')
}

function codeFor(verdict: Decision): 0 | 1 | 2 {
  if (verdict === 'pass') return 0
  return verdict === 'fail' ? 1 : 2
}

type Scored =
  | {kind: 'done'; outcome: ScoreOutcome; result: PinResult | undefined}
  | {kind: 'stopped'; file: string; body: unknown; outcome: ScoreOutcome}

function refused(errors: readonly string[], checks: readonly LinkageCheck[]): Scored {
  const text = ['REFUSED', ...errors.slice(0, 8).map((error) => `  ${error}`)].join('\n')
  return {kind: 'stopped', file: 'refusal.json', body: {errors, linkage: checks}, outcome: {code: 3, text}}
}

function undecided(errors: readonly string[]): Scored {
  const text = `verdict: UNDECIDED: ${errors.join('; ')}`
  return {kind: 'stopped', file: 'undecided.json', body: {errors}, outcome: {code: 2, text}}
}

function clearVerdicts(runDir: string): void {
  rmSync(join(runDir, SCORE_DIR), {recursive: true, force: true})
  rmSync(join(runDir, RESULT_FILE), {force: true})
}

function markError(runDir: string, message: string): void {
  try {
    write(join(runDir, SCORE_DIR, 'error.json'), {message})
  } catch {
    return
  }
}

function errored(runDir: string, error: unknown): ScoreOutcome {
  const message = error instanceof Error ? error.message : String(error)
  if (existsSync(runDir)) markError(runDir, message)
  return {code: 4, text: `ERROR\n  ${message}`}
}

function sheetsFor(args: ScoreArgs, runDir: string): string | undefined {
  return args.sheetsDir ?? (existsSync(join(runDir, 'sheets')) ? join(runDir, 'sheets') : undefined)
}

function scoreAll(
  prepared: Prepared,
  plans: readonly PinPlan[],
  raters: Raters,
  renderer: Renderer | undefined,
  records: readonly Measurement[],
): PinScore[] {
  return prepared.pinSlots.map((pinSlots, index) =>
    scorePin({
      runId: prepared.log.runId,
      pinSlots,
      plan: plans[index] ?? {pin: pinSlots.pin, c: [], e: []},
      raters,
      d: readD(pinSlots.pin, renderer, prepared, records),
    }),
  )
}

type Verdicts = {
  prepared: Prepared
  scores: readonly PinScore[]
  exit: {verdict: Decision; reasons: string[]; pin: string | undefined}
  raters: Raters
  outcomes: readonly MeasureOutcome[]
}

function writeVerdicts(stage: string, verdicts: Verdicts): void {
  const {prepared, scores, exit, raters, outcomes} = verdicts
  for (const score of scores) write(join(stage, score.pin, 'score.json'), score.result)
  write(join(stage, 'report.json'), {
    runId: prepared.log.runId,
    linkage: prepared.checks,
    exit,
    raters: raters.ok ? raters.reliability : {undecided: raters.reason},
    pins: scores.map((score) => score.report),
    rebase: outcomes.map((outcome) => ({
      pin: outcome.record.pin,
      variantId: outcome.record.variantId,
      siteKey: outcome.siteKey,
      regenerated: outcome.regenerated ?? null,
      note: outcome.note,
    })),
  })
}

function pinOrder(args: ScoreArgs, scores: readonly PinScore[]): string[] {
  const pins = scores.map((score) => score.pin)
  if (args.cheapestFirst.length > 0) return [...args.cheapestFirst]
  return pins.length === 1 ? pins : []
}

async function scoreInto(args: ScoreArgs, runDir: string, stage: string): Promise<Scored> {
  const prep = prepareRun({runDir, corpusDir: args.corpusDir, variantsPath: args.variantsPath})
  if (!prep.ok) return prep.verdict === 'refused' ? refused(prep.errors, prep.checks) : undecided(prep.errors)
  const prepared = prep.prepared
  const plans = prepared.pinSlots.map((slots) => planPin(runDir, prepared.log.runId, slots))
  const sites = imageSites(prepared, plans)
  const hasSnapshot = sites.some((siteKey) => existsSync(join(runDir, 'captures', siteKey, SNAPSHOT_FILE)))
  const needsBrowser = hasSnapshot || prepared.log.pins.some((pin) => pin.rebases.length > 0)
  const renderer = needsBrowser ? await tryOpenRenderer() : undefined
  try {
    const outcomes = await measureAll(renderer, runDir, prepared)
    const records = sortedMeasurements(outcomes)
    write(join(stage, 'rebase-measurements.json'), {v: 1, records})
    if (prepared.corpus !== undefined) {
      writePackets(stage, packetItems(prepared.corpus, plans), await renderImages(renderer, runDir, sites))
      const leaks = findLeaks(stage, [...prepared.log.pins.map((pin) => pin.pin), prepared.log.runId])
      if (leaks.length > 0) return refused(leaks, prepared.checks)
    }
    const raters = readRaters(plans, sheetsFor(args, runDir))
    const scores = scoreAll(prepared, plans, raters, renderer, records)
    const linkage = linkageOutcome(prepared.checks)
    const exit = selectExit(pinOrder(args, scores), scores, linkage)
    writeVerdicts(stage, {prepared, scores, exit, raters, outcomes})
    const problems = prepared.checks
      .filter((entry) => entry.verdict !== 'pass')
      .map((entry) => `${entry.verdict} ${entry.id}: ${entry.detail}`)
    return {
      kind: 'done',
      outcome: {code: codeFor(exit.verdict), text: render(scores, exit, problems)},
      result: linkage === 'pass' ? scores.find((score) => score.pin === exit.pin)?.result : undefined,
    }
  } finally {
    await renderer?.close()
  }
}

export async function scoreRun(args: ScoreArgs): Promise<ScoreOutcome> {
  const runDir = resolve(args.runDir)
  try {
    clearVerdicts(runDir)
    const stage = mkdtempSync(join(runDir, STAGING_PREFIX))
    try {
      const scored = await scoreInto(args, runDir, stage)
      if (scored.kind === 'stopped') {
        write(join(runDir, SCORE_DIR, scored.file), scored.body)
        return scored.outcome
      }
      renameSync(stage, join(runDir, SCORE_DIR))
      if (scored.result !== undefined) write(join(runDir, RESULT_FILE), scored.result)
      return scored.outcome
    } finally {
      rmSync(stage, {recursive: true, force: true})
    }
  } catch (error) {
    return errored(runDir, error)
  }
}
