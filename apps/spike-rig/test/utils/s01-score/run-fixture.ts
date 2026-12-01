import {mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {sha256} from '../../../src/s01/score/corpus.js'
import {DEFAULT_VARIANTS_PATH, readVariants, slotId} from '../../../src/s01/score/variants.js'
import {PAGE_HTML, wrapMhtml, overlaySource} from './page.js'

export const RUN_ID = '20261130T1200Z-fixture'
const LOCKED_AT = '2026-12-05T10:00:00Z'
export const PIN_CHEAP = 'model-cheap-fixture'
export const PIN_DEAR = 'model-dear-fixture'
export const FIRST_SITES = ['bbc.com', 'npr.org', 'plausible.io', 'todoist.com', 'allbirds.com', 'nopcommerce.com']

const BASE_SPEC = '---\nmodule: variant\n---\n# Variant for fixture\n'
const RUN_START = Date.parse('2026-12-06T10:00:00Z')

export type TurnSpec = {
  attributed: boolean
  firstChecked: number | null
  kept: boolean
  snapshot: 'changed' | 'same' | 'none'
}

export type RebasePlan = {original: string; regenerated: string | 'failed'} | undefined

export type RunOptions = {
  pins?: string[]
  skip?: readonly string[]
  drop?: readonly string[]
  ledger?: readonly {pin: string; variantId: string; turnIndex: number; attempts?: number}[]
  turn?: (pin: string, variantId: string, turnIndex: number) => Partial<TurnSpec>
  doctrine?: (pin: string, variantId: string, turnIndex: number) => string
  corpus?: boolean
  lockedAt?: string
  voided?: readonly string[]
  smokeInCorpus?: boolean
  leak?: string
  promptHash?: (pin: string, variantId: string, turnIndex: number, honest: string) => string
  rewrite?: (file: {pin: string; variantId: string}, rows: string[]) => string[]
  rebase?: (pin: string, variantId: string, siteKey: string) => RebasePlan
}

export type RunFixture = {
  runDir: string
  corpusDir: string | undefined
  sheetsDir: string
  variants: {variantId: string; sites: [string, string]}[]
}

const DEFAULT_TURN: TurnSpec = {attributed: true, firstChecked: 1, kept: true, snapshot: 'changed'}

function promptText(variantId: string, turnIndex: number, leak: string | undefined = undefined): string {
  return `Please change region ${turnIndex} of the page in variant ${variantId} as described${leak === undefined || turnIndex !== 1 ? '' : ` by ${leak}`}`
}

function claim() {
  return {promptLines: [3, 4], file: 'src/overlay.ts', lines: [1, 2], direction: 'prompt_to_code'}
}

function specCalls(spec: TurnSpec) {
  const count = spec.firstChecked === null ? (spec.attributed ? 1 : 0) : spec.firstChecked
  return Array.from({length: count}, (_, index) => ({
    seq: index,
    name: 'spec_record',
    rawName: 'mcp__conciv__spec_record',
    input: {module: 'variant', attribution: spec.attributed ? [claim()] : [], summary: 's'},
    output: {outcome: spec.firstChecked === index + 1 ? 'checked' : 'refused'},
    ok: true,
  }))
}

function turnLine(pin: string, variantId: string, turnIndex: number, spec: TurnSpec, options: RunOptions): string {
  const calls = specCalls(spec)
  const honest = sha256(promptText(variantId, turnIndex, options.leak))
  const started = RUN_START + (turnIndex * 120 + (pin === PIN_DEAR ? 7 : 0)) * 1000
  return JSON.stringify({
    v: 1,
    kind: 'turn',
    runId: RUN_ID,
    pin,
    variantId,
    turnIndex,
    promptId: slotId(variantId, turnIndex),
    promptSha256: options.promptHash?.(pin, variantId, turnIndex, honest) ?? honest,
    doctrineVersion: options.doctrine?.(pin, variantId, turnIndex) ?? 'v0',
    startedAt: new Date(started).toISOString(),
    endedAt: new Date(started + 60_000).toISOString(),
    toolCalls: calls,
    specRecord: {
      calls: calls.length,
      firstCheckedAt: spec.firstChecked,
      attributionNonEmpty: spec.attributed && calls.length > 0,
    },
    overlayPreview: {calls: 1, lastOk: spec.kept},
    kept: spec.kept,
    headBefore: `h${turnIndex - 1}`,
    headAfter: spec.kept ? `h${turnIndex}` : `h${turnIndex - 1}`,
    usage: {inputTokens: 100, outputTokens: 10},
  })
}

function writeCorpus(root: string, variants: RunFixture['variants'], options: RunOptions): string {
  const dir = join(root, 'corpus')
  mkdirSync(dir)
  const prompts = variants.flatMap((variant) =>
    Array.from({length: 10}, (_, index) => {
      const turnIndex = index + 1
      const link = turnIndex === 4 || turnIndex === 9 ? {revises: slotId(variant.variantId, turnIndex - 2)} : {}
      return {
        promptId: slotId(variant.variantId, turnIndex),
        variantId: variant.variantId,
        turnIndex,
        siteKey: variant.sites[turnIndex <= 5 ? 0 : 1],
        text: promptText(variant.variantId, turnIndex, options.leak),
        pick: turnIndex % 2 === 0 ? {text: 'Headline', role: 'heading'} : undefined,
        ...link,
      }
    }),
  )
  const body = `${prompts.map((prompt) => JSON.stringify(prompt)).join('\n')}\n`
  writeFileSync(join(dir, 'prompts-v1.jsonl'), body)
  const smoke = Array.from({length: 6}, (_, index) => ({
    promptId: `smoke-${index}`,
    variantId: 'smoke',
    turnIndex: index + 1,
    siteKey: 'bbc.com',
    text:
      options.smokeInCorpus === true && index === 0 ? promptText('v1', 3) : `Smoke request number ${index} for the rig`,
  }))
  writeFileSync(join(dir, 'smoke-v1.jsonl'), `${smoke.map((prompt) => JSON.stringify(prompt)).join('\n')}\n`)
  writeFileSync(
    join(dir, 'LOCK.json'),
    JSON.stringify({v: 1, lockedAt: options.lockedAt ?? LOCKED_AT, corpusSha256: sha256(body)}),
  )
  if (options.voided !== undefined) {
    writeFileSync(
      join(dir, 'voided.json'),
      JSON.stringify({v: 1, voided: options.voided.map((promptId) => ({promptId}))}),
    )
  }
  return dir
}

function writeRebase(
  runDir: string,
  pin: string,
  variantId: string,
  sites: readonly string[],
  options: RunOptions,
): string[] {
  return sites.flatMap((siteKey) => {
    const plan = options.rebase?.(pin, variantId, siteKey)
    if (plan === undefined) return []
    const base = join(runDir, pin, variantId)
    mkdirSync(join(base, 'turn-10'), {recursive: true})
    mkdirSync(join(base, 'rebase', siteKey), {recursive: true})
    mkdirSync(join(runDir, 'captures', siteKey), {recursive: true})
    writeFileSync(join(runDir, 'captures', siteKey, 'snapshot.mhtml'), wrapMhtml(PAGE_HTML))
    writeFileSync(join(runDir, 'captures', siteKey, 'capture.json'), '{}')
    writeFileSync(join(base, 'turn-10', 'overlay.ts'), overlaySource(plan.original))
    const regenerated = plan.regenerated === 'failed' ? plan.original : plan.regenerated
    writeFileSync(join(base, 'rebase', siteKey, 'overlay.ts'), overlaySource(regenerated))
    return [
      JSON.stringify({
        v: 1,
        kind: 'rebase',
        runId: RUN_ID,
        pin,
        variantId,
        siteKey,
        sourceHead: 'h10',
        capturePath: `captures/${siteKey}/capture.json`,
        regeneratedOverlayPath: `rebase/${siteKey}/overlay.ts`,
        originalOverlayPath: 'turn-10/overlay.ts',
        ok: plan.regenerated !== 'failed',
      }),
    ]
  })
}

function writeSnapshot(
  runDir: string,
  pin: string,
  variantId: string,
  turnIndex: number,
  spec: TurnSpec,
  current: string,
): string {
  const dir = join(runDir, pin, variantId, `turn-${String(turnIndex).padStart(2, '0')}`)
  mkdirSync(dir, {recursive: true})
  if (spec.snapshot === 'none') return current
  const after = spec.snapshot === 'changed' ? `${current}Sentence ${slotId(variantId, turnIndex)} is here.\n` : current
  writeFileSync(join(dir, 'variant.napl'), after)
  return spec.kept ? after : current
}

function writeVariant(runDir: string, pin: string, variant: RunFixture['variants'][number], options: RunOptions): void {
  const rows: string[] = []
  let current = BASE_SPEC
  mkdirSync(join(runDir, pin, variant.variantId, 'turn-00'), {recursive: true})
  writeFileSync(join(runDir, pin, variant.variantId, 'turn-00', 'variant.napl'), BASE_SPEC)
  for (let turnIndex = 1; turnIndex <= 10; turnIndex++) {
    const spec = {...DEFAULT_TURN, ...options.turn?.(pin, variant.variantId, turnIndex)}
    current = writeSnapshot(runDir, pin, variant.variantId, turnIndex, spec, current)
    if (!options.drop?.includes(`${pin}|${variant.variantId}|${turnIndex}`)) {
      rows.push(turnLine(pin, variant.variantId, turnIndex, spec, options))
    }
  }
  rows.push(...writeRebase(runDir, pin, variant.variantId, variant.sites, options))
  const written = options.rewrite?.({pin, variantId: variant.variantId}, rows) ?? rows
  writeFileSync(join(runDir, pin, `${variant.variantId}.jsonl`), `${written.join('\n')}\n`)
}

export function makeRun(options: RunOptions = {}): RunFixture {
  const root = tempDir('s01-score-')
  const runDir = join(root, RUN_ID)
  mkdirSync(runDir)
  const variants = readVariants(DEFAULT_VARIANTS_PATH) ?? []
  const ran = variants.filter((variant) => options.skip?.includes(variant.variantId) !== true)
  for (const pin of options.pins ?? [PIN_CHEAP]) {
    mkdirSync(join(runDir, pin), {recursive: true})
    for (const variant of ran) writeVariant(runDir, pin, variant, options)
  }
  const ledger = (options.ledger ?? []).flatMap(({attempts = 2, ...entry}) =>
    Array.from({length: attempts}, (_, attempt) =>
      JSON.stringify({
        ...entry,
        reason: 'harness-exit',
        error: 'exit 137',
        startedAt: `2026-12-06T09:0${attempt}:00Z`,
        endedAt: `2026-12-06T09:0${attempt}:30Z`,
      }),
    ),
  )
  if (ledger.length > 0) writeFileSync(join(runDir, 'exclusions.jsonl'), `${ledger.join('\n')}\n`)
  const corpusDir = options.corpus === false ? undefined : writeCorpus(root, variants, options)
  return {runDir, corpusDir, sheetsDir: join(runDir, 'sheets'), variants}
}

export function flat(variantId: string, turnIndex: number): number {
  return (Number(variantId.slice(1)) - 1) * 10 + turnIndex
}

export function readText(path: string): string {
  return readFileSync(path, 'utf8')
}
