import {existsSync, mkdirSync, writeFileSync} from 'node:fs'
import {join, resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import type {Decision} from './bounds.js'
import {selectExit} from './exit.js'
import {packetItems, planPin, type PinPlan} from './items.js'
import {linkageOutcome} from './linkage.js'
import {measureRebase, SNAPSHOT_FILE, type MeasureOutcome} from './measure.js'
import {findLeaks, writePackets, type PacketImages} from './packets.js'
import {prepareRun, type Prepared} from './prepare.js'
import {judgePinD, type Measurement} from './rebase.js'
import {openRenderer, type Renderer} from './render.js'
import {readSheets} from './sheets.js'
import {measureReliability, scorePin, type DRead, type PinScore, type Raters} from './score-pin.js'
import type {Pair} from './agreement.js'

export type ScoreArgs = {
  runDir: string
  cheapestFirst: readonly string[]
  corpusDir?: string | undefined
  sheetsDir?: string | undefined
  variantsPath?: string | undefined
}

export type ScoreOutcome = {code: 0 | 1 | 2 | 3; text: string}

const SCORE_DIR = 'score'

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

function refused(errors: readonly string[]): ScoreOutcome {
  return {code: 3, text: ['REFUSED', ...errors.slice(0, 8).map((error) => `  ${error}`)].join('\n')}
}

export async function scoreRun(args: ScoreArgs): Promise<ScoreOutcome> {
  const runDir = resolve(args.runDir)
  const outDir = join(runDir, SCORE_DIR)
  const prep = prepareRun({runDir, corpusDir: args.corpusDir, variantsPath: args.variantsPath})
  if (!prep.ok) {
    write(join(outDir, 'refusal.json'), {errors: prep.errors, linkage: prep.checks})
    return refused(prep.errors)
  }
  const prepared = prep.prepared
  const plans = prepared.pinSlots.map((slots) => planPin(runDir, prepared.log.runId, slots))
  const sites = imageSites(prepared, plans)
  const hasSnapshot = sites.some((siteKey) => existsSync(join(runDir, 'captures', siteKey, SNAPSHOT_FILE)))
  const needsBrowser = hasSnapshot || prepared.log.pins.some((pin) => pin.rebases.length > 0)
  const renderer = needsBrowser ? await tryOpenRenderer() : undefined
  try {
    const outcomes = await measureAll(renderer, runDir, prepared)
    const records = sortedMeasurements(outcomes)
    write(join(outDir, 'rebase-measurements.json'), {v: 1, records})
    if (prepared.corpus !== undefined) {
      writePackets(outDir, packetItems(prepared.corpus, plans), await renderImages(renderer, runDir, sites))
      const leaks = findLeaks(outDir, [...prepared.log.pins.map((pin) => pin.pin), prepared.log.runId])
      if (leaks.length > 0) return refused(leaks)
    }
    const sheetsDir = args.sheetsDir ?? (existsSync(join(runDir, 'sheets')) ? join(runDir, 'sheets') : undefined)
    const raters = readRaters(plans, sheetsDir)
    const scores = prepared.pinSlots.map((pinSlots, index) =>
      scorePin({
        runId: prepared.log.runId,
        pinSlots,
        plan: plans[index] ?? {pin: pinSlots.pin, c: [], e: []},
        raters,
        d: readD(pinSlots.pin, renderer, prepared, records),
      }),
    )
    const linkage = linkageOutcome(prepared.checks)
    const pins = scores.map((score) => score.pin)
    const order = args.cheapestFirst.length > 0 ? args.cheapestFirst : pins.length === 1 ? pins : []
    const exit = selectExit(order, scores, linkage)
    for (const score of scores) write(join(outDir, score.pin, 'score.json'), score.result)
    write(join(outDir, 'report.json'), {
      runId: prepared.log.runId,
      linkage: prepared.checks,
      exit,
      raters: raters.ok ? raters.reliability : {undecided: raters.reason},
      pins: scores.map((score) => score.report),
      rebase: outcomes.map((outcome) => ({
        pin: outcome.record.pin,
        variantId: outcome.record.variantId,
        siteKey: outcome.siteKey ?? null,
        regenerated: outcome.regenerated ?? null,
        note: outcome.note,
      })),
    })
    const chosen = scores.find((score) => score.pin === exit.pin)
    if (linkage === 'pass' && chosen !== undefined) write(join(runDir, 'result.json'), chosen.result)
    const problems = prepared.checks
      .filter((entry) => entry.verdict !== 'pass')
      .map((entry) => `${entry.verdict} ${entry.id}: ${entry.detail}`)
    return {code: codeFor(exit.verdict), text: render(scores, exit, problems)}
  } finally {
    await renderer?.close()
  }
}
