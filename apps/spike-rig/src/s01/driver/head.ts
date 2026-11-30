import {readFile, writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import type {AttributionClaim} from '@internal/plugin-napl/contracts/tools'
import type {NaplDriver, NaplResult} from '@internal/plugin-napl/driver'
import {OVERLAY_FILE, SPEC_FILE} from './layout.js'

export type HeadFiles = {spec: string; overlay: string}

export type KeepOutcome = {kept: boolean; error?: string}

const MODULE = 'variant'

export async function readWorkspaceFiles(dir: string): Promise<HeadFiles> {
  const [spec, overlay] = await Promise.all([
    readFile(join(dir, SPEC_FILE), 'utf8'),
    readFile(join(dir, OVERLAY_FILE), 'utf8'),
  ])
  return {spec, overlay}
}

function describeFailure(step: string, result: NaplResult): string {
  return `napl ${step} failed (${result.naplOutcome ?? `exit ${result.exitCode}`}): ${(result.stdout || result.stderr).slice(0, 600)}`
}

export async function requireHead(napl: NaplDriver): Promise<string> {
  const head = await napl.head()
  if (head === null) throw new Error('the Variant workspace has no napl head')
  return head
}

export async function discardTurn(napl: NaplDriver, dir: string, head: HeadFiles): Promise<string | undefined> {
  const restored = await napl.restore({target: 'typescript', apply: true})
  const now = await readWorkspaceFiles(dir)
  await Promise.all([
    now.spec === head.spec ? undefined : writeFile(join(dir, SPEC_FILE), head.spec),
    now.overlay === head.overlay ? undefined : writeFile(join(dir, OVERLAY_FILE), head.overlay),
  ])
  return restored.exitCode === 0 ? undefined : describeFailure('restore', restored)
}

export async function keepTurn(napl: NaplDriver, claims: AttributionClaim[]): Promise<KeepOutcome> {
  const staged = await napl.add({module: MODULE, attribution: claims, check: false})
  if (staged.exitCode !== 0) return {kept: false, error: describeFailure('add', staged)}
  const committed = await napl.commit()
  if (committed.exitCode !== 0) return {kept: false, error: describeFailure('commit', committed)}
  return {kept: true}
}
