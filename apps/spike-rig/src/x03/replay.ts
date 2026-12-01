import {createHash} from 'node:crypto'
import {readFile, writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import type {AttributionClaim} from '@internal/plugin-napl/contracts/tools'
import {createNaplDriver} from '@internal/plugin-napl/driver'
import {createVariantWorkspace} from '@internal/plugin-napl/workspace'
import {renderOverlay, renderPrompt, truthClaims, type Item} from '../s04/model.js'
import {foldLive, type LiveSentence, type RecordedAmendment} from './reconcile.js'

export type ReplayEnv = {bin: string; root: string; overlayPackageDir: string}

export type ReplayResult = {head: string; sentences: string[]}

export type ReplayComparison = {headEqual: boolean; specEqual: boolean}

const MODULE = 'variant'
const PROMPT_FILE = 'variant.napl'
const OVERLAY_FILE = 'src/overlay.ts'
const VARIANT_ID = 'x03'
const SITE_KEY = 'replay.fixture.test'

export function foldAmendments(amendments: readonly RecordedAmendment[]): LiveSentence[] {
  return amendments
    .toSorted((left, right) => left.order - right.order)
    .reduce<LiveSentence[]>(
      (live, amendment) => (amendment.proposal === null ? live : foldLive(live, amendment.eventId, amendment.proposal)),
      [],
    )
}

function digestEdits(amendment: RecordedAmendment | undefined): string {
  const body = JSON.stringify({edits: amendment?.edits ?? [], attribution: amendment?.proposal?.attribution ?? []})
  return createHash('sha256').update(body).digest('hex').slice(0, 8)
}

function toItems(amendments: readonly RecordedAmendment[], live: readonly LiveSentence[]): Item[] {
  return live.map((entry, index) => {
    const id = `op-${index + 1}`
    const digest = digestEdits(amendments.find((amendment) => amendment.eventId === entry.id))
    return {
      id,
      sentence: entry.sentence,
      ops: [`    {id: '${id}', kind: 'hide', target: {css: '.x03-${digest}'}},`],
    }
  })
}

function toClaims(basePrompt: string, items: readonly Item[]): AttributionClaim[] {
  return truthClaims(basePrompt, items).map((claim) => ({
    promptLines: [claim.promptLine, claim.promptLine],
    file: OVERLAY_FILE,
    lines: [claim.firstLine, claim.lastLine],
    direction: 'prompt_to_code',
  }))
}

function failure(
  step: string,
  outcome: {naplOutcome?: string; exitCode: number; stdout: string; stderr: string},
): Error {
  return new Error(
    `napl ${step} failed (${outcome.naplOutcome ?? outcome.exitCode}): ${(outcome.stdout || outcome.stderr).slice(0, 400)}`,
  )
}

export async function replayOnFreshWorkspace(
  env: ReplayEnv,
  label: string,
  amendments: readonly RecordedAmendment[],
): Promise<ReplayResult> {
  const driver = (cwd: string) => createNaplDriver({bin: env.bin, cwd})
  const created = await createVariantWorkspace({
    root: join(env.root, label),
    variantId: VARIANT_ID,
    siteKey: SITE_KEY,
    driver,
    overlayPackageDir: env.overlayPackageDir,
  })
  const live = foldAmendments(amendments)
  if (live.length === 0) return {head: created.head, sentences: []}
  const items = toItems(amendments, live)
  const basePrompt = await readFile(join(created.dir, PROMPT_FILE), 'utf8')
  await writeFile(join(created.dir, PROMPT_FILE), renderPrompt(basePrompt, items))
  await writeFile(join(created.dir, OVERLAY_FILE), renderOverlay(items))
  const napl = driver(created.dir)
  const staged = await napl.add({module: MODULE, attribution: toClaims(basePrompt, items), check: false})
  if (staged.exitCode !== 0) throw failure('add', staged)
  const committed = await napl.commit()
  if (committed.exitCode !== 0) throw failure('commit', committed)
  const head = await napl.head()
  if (head === null) throw new Error('napl reported no head after the commit')
  return {head, sentences: live.map((entry) => entry.sentence)}
}

function normalizeSentence(sentence: string): string {
  return sentence
    .toLowerCase()
    .replaceAll(/\s+/g, ' ')
    .replaceAll(/[.!?]+$/g, '')
    .trim()
}

export function compareReplays(first: ReplayResult, second: ReplayResult): ReplayComparison {
  const left = first.sentences.map(normalizeSentence).toSorted()
  const right = second.sentences.map(normalizeSentence).toSorted()
  return {headEqual: first.head === second.head, specEqual: left.join('\n') === right.join('\n')}
}
