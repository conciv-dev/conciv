import {writeFileSync} from 'node:fs'
import {delimiter, join} from 'node:path'
import {localSandbox} from '../../src/local-sandbox.js'
import {tempDir} from '@internal/vitest-config/temp-dir'
import type {SandboxProvider} from '@tanstack/ai-sandbox'

const FAKE_AGENT = join(import.meta.dirname, '..', 'fixtures', 'acp', 'agent.mjs')

export function fakeGeminiSandbox(): SandboxProvider {
  const bin = tempDir('fake-gemini-bin-')
  writeFileSync(
    join(bin, 'gemini'),
    `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(FAKE_AGENT)} "$@"\n`,
    {mode: 0o755},
  )
  const local = localSandbox({dir: tempDir('fake-gemini-workspace-')})
  return {
    ...local,
    create: async (input) => {
      const handle = await local.create(input)
      await handle.env.set({PATH: [bin, process.env.PATH ?? ''].join(delimiter)})
      return handle
    },
  }
}
