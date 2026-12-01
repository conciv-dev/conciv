import {mkdirSync, symlinkSync, writeFileSync} from 'node:fs'
import {dirname, join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {tempDir} from '@internal/vitest-config/temp-dir'

export const FIXTURE_STORE = fileURLToPath(new URL('../../../fixtures/x03/store', import.meta.url))
export const FIXTURE_CONSENT = fileURLToPath(new URL('../../../fixtures/x03/consent.json', import.meta.url))
export const SALT = 'fixture-salt-0123456789'

const CONSENT = {
  owner: 'fixture-owner',
  grantedAt: '2026-11-01T00:00:00.000Z',
  scope: 'x03-stage-a',
  expiresAt: '2099-01-01T00:00:00.000Z',
}

function writeJson(path: string, value: unknown): string {
  mkdirSync(dirname(path), {recursive: true})
  writeFileSync(path, `${JSON.stringify(value)}\n`)
  return path
}

export function consentFile(patch: Record<string, unknown> = {}): string {
  return writeJson(join(tempDir('consent-'), 'consent.json'), {...CONSENT, ...patch})
}

function line(record: Record<string, unknown>): string {
  return JSON.stringify(record)
}

export function promptLines(
  sessionId: string,
  prompts: readonly {text: string; answered: boolean; model?: string | null}[],
): string {
  return prompts
    .flatMap((prompt, index) => {
      const stamp = `2026-11-03T08:${String(index).padStart(2, '0')}:00.000Z`
      const user = line({
        type: 'user',
        uuid: `c${String(index).padStart(7, '0')}-0000-4000-8000-000000000001`,
        sessionId,
        timestamp: stamp,
        cwd: '/home/fixtureuser/app',
        message: {role: 'user', content: prompt.text},
      })
      const answer = line({
        type: 'assistant',
        uuid: `c${String(index).padStart(7, '0')}-0000-4000-8000-000000000002`,
        sessionId,
        timestamp: stamp,
        message: {
          role: 'assistant',
          ...(prompt.model === null ? {} : {model: prompt.model ?? 'claude-fixture'}),
          content: [{type: 'text', text: 'ok'}],
        },
      })
      return prompt.answered ? [user, answer] : [user]
    })
    .join('\n')
}

export function writeStore(files: Record<string, string>): string {
  const root = tempDir('store-')
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, name)), {recursive: true})
    writeFileSync(join(root, name), `${text}\n`)
  }
  return root
}

export function symlinkTo(target: string, name = 'link'): string {
  const path = join(tempDir('link-'), name)
  symlinkSync(target, path)
  return path
}
