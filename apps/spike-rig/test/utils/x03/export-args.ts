import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {PromptEventCaptureSchema} from '@internal/plugin-napl/contracts/prompt-event'
import {FIXTURE_CONSENT, FIXTURE_STORE, SALT} from './store.js'

export const WORKTREE = fileURLToPath(new URL('../../../../../', import.meta.url))
export const RUN_INSTANT = '2026-11-30T00:00:00.000Z'
export const REDACTED = 'redacted-model'
export const COUNTS = {exported: 5, skippedOversize: 0, skippedNoTranscript: 1}

export function exportArgs(out: string, overrides: Record<string, string | undefined> = {}): string[] {
  const flags = {store: FIXTURE_STORE, consent: FIXTURE_CONSENT, salt: SALT, out, ...overrides}
  return Object.entries(flags).flatMap(([name, value]) => (value === undefined ? [] : [`--${name}`, value]))
}

export function freshOut(): string {
  return join(tempDir('out-'), 'events.jsonl')
}

export function readEvents(out: string): Record<string, unknown>[] {
  return readFileSync(out, 'utf8')
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => PromptEventCaptureSchema.parse(JSON.parse(line)))
}
