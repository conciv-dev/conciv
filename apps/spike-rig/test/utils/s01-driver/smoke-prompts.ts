import {writeFileSync} from 'node:fs'
import {join} from 'node:path'

export const SMOKE_RUN_NAME = '20261130T1200Z-0.27'

export function writeSmokePrompts(dir: string, overrides: Record<string, unknown> = {}): string {
  const path = join(dir, 'smoke-v1.jsonl')
  const prompt = {
    v: 1,
    promptId: 'v1-t01',
    variantId: 'v1',
    turnIndex: 1,
    siteKey: 'bbc.com',
    text: 'Hide the cookie banner.',
    ...overrides,
  }
  writeFileSync(path, `${JSON.stringify(prompt)}\n`)
  return path
}
