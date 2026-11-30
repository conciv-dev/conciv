import {createHash} from 'node:crypto'
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {z} from 'zod'
import {runScript, type CheckRow, type Outcome} from './protocol-check.js'

export type Prompt = {[key: string]: unknown}

export type Edit = [promptId: string, change: Prompt]

type Lock = {
  v: number
  protocolVersion: number
  lockedAt: string
  lockedBy: string
  corpusSha256: string
  captureSha256: {[siteKey: string]: string}
  snapshotSha256: {[siteKey: string]: string}
  promptCaptureSha256: {[promptId: string]: string}
}

export type Locked = {dir: string; lockPath: string; lock: Lock; records: Prompt[]}

const VariantsSchema = z.object({variants: z.array(z.object({variantId: z.string(), sites: z.array(z.string())}))})

const VARIANTS = VariantsSchema.parse(
  JSON.parse(readFileSync(new URL('../../spikes/S-01/protocol/variants-v1.json', import.meta.url), 'utf8')),
)

const BLOCK_SHAPE = [
  {kind: 'restyle', ops: ['setStyle'], pick: true},
  {kind: 'declutter', ops: ['hide'], pick: false},
  {kind: 'retext', ops: ['setText'], pick: true},
  {kind: 'revise', ops: ['setStyle'], pick: false, revises: 1},
  {kind: 'restyle', ops: ['css'], pick: true, extends: 2},
]

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

function buildPrompt(variantId: string, siteKey: string, block: number, position: number, serial: number): Prompt {
  const shape = BLOCK_SHAPE[position - 1]
  const turnIndex = block * 5 + position
  const id = (target: number | undefined) =>
    target === undefined ? undefined : `${variantId}-t${pad(block * 5 + target)}`
  return {
    v: 1,
    promptId: `${variantId}-t${pad(turnIndex)}`,
    variantId,
    turnIndex,
    siteKey,
    text: `Synthetic validator sentence number ${serial} for testing`,
    kind: shape?.kind,
    revises: id(shape?.revises),
    extends: id(shape?.extends),
    pick: shape?.pick ? {css: `#region-${serial}`} : undefined,
    expressibleWith: shape?.ops,
    source: 'product-lead',
    approvedBy: 'QA',
  }
}

export function buildCorpus(): Prompt[] {
  let serial = 0
  const records: Prompt[] = []
  for (const variant of VARIANTS.variants) {
    variant.sites.forEach((siteKey, block) => {
      for (let position = 1; position <= 5; position++) {
        serial += 1
        records.push(buildPrompt(variant.variantId, siteKey, block, position, serial))
      }
    })
  }
  return records
}

export function toText(records: Prompt[]): string {
  return records.map((record) => JSON.stringify(record)).join('\n') + '\n'
}

export function editedCorpus(edits: Edit[]): Prompt[] {
  return edits.reduce(
    (records, [promptId, change]) =>
      records.map((record) => (record.promptId === promptId ? {...record, ...change} : record)),
    buildCorpus(),
  )
}

export function runCorpus(records: Prompt[], args: string[] = []): Outcome {
  return runScript('corpus-check', ['-', ...args], toText(records))
}

export function editRow(
  name: string,
  edits: Edit[],
  line: string,
  match: RegExp,
  extra: Partial<Pick<CheckRow, 'code'>> & {args?: string[]} = {},
): CheckRow {
  const {args, ...rest} = extra
  return {name, run: () => runCorpus(editedCorpus(edits), args), expects: [{line, match}], ...rest}
}

export function words(count: number): string {
  return Array.from({length: count}, (_, index) => `word${index}`).join(' ')
}

function sha(content: string): string {
  return createHash('sha256').update(content).digest('hex')
}

export function lockedCorpus(records: Prompt[] = buildCorpus()): Locked {
  const dir = tempDir('corpus-')
  const captureSha256: Lock['captureSha256'] = {}
  const snapshotSha256: Lock['snapshotSha256'] = {}
  const promptCaptureSha256: Lock['promptCaptureSha256'] = {}
  for (const siteKey of VARIANTS.variants.flatMap((variant) => variant.sites)) {
    const capture = `{"site":"${siteKey}"}`
    const snapshot = `snapshot of ${siteKey}`
    mkdirSync(join(dir, siteKey, 'prompts'), {recursive: true})
    writeFileSync(join(dir, siteKey, 'capture.json'), capture)
    writeFileSync(join(dir, siteKey, 'snapshot.mhtml'), snapshot)
    captureSha256[siteKey] = sha(capture)
    snapshotSha256[siteKey] = sha(snapshot)
  }
  for (const record of records.filter((candidate) => candidate.pick !== undefined)) {
    const body = `{"prompt":"${record.promptId}"}`
    writeFileSync(join(dir, String(record.siteKey), 'prompts', `${record.promptId}.json`), body)
    promptCaptureSha256[String(record.promptId)] = sha(body)
  }
  const lock: Lock = {
    v: 1,
    protocolVersion: 1,
    lockedAt: '2026-12-05T10:00:00Z',
    lockedBy: 'test',
    corpusSha256: sha(toText(records)),
    captureSha256,
    snapshotSha256,
    promptCaptureSha256,
  }
  const lockPath = join(dir, 'LOCK.json')
  writeFileSync(lockPath, JSON.stringify(lock))
  return {dir, lockPath, lock, records}
}

export function runLocked(
  setup: Locked,
  lock: object = setup.lock,
  extra: string[] = ['--captures', setup.dir],
): Outcome {
  writeFileSync(setup.lockPath, JSON.stringify(lock))
  return runCorpus(setup.records, ['--lock', setup.lockPath, ...extra])
}

export function withoutKey(map: {[key: string]: string}, key: string): {[key: string]: string} {
  return Object.fromEntries(Object.entries(map).filter(([name]) => name !== key))
}

export function withoutFields(lock: Lock, fields: string[]): object {
  return Object.fromEntries(Object.entries(lock).filter(([name]) => !fields.includes(name)))
}
