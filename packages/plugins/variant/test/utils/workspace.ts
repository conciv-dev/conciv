import {mkdir, writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {tempDir} from '@internal/vitest-config/temp-dir'

const PROMPT =
  '---\nmodule: variant\ndeps: []\nroots: [variant]\ntargets: [typescript]\n---\n# Variant for shop.fixture.test\n\nHide the cookie banner.\n'

const EMPTY_OVERLAY =
  "import type {Overlay} from '@internal/overlay'\n\nexport const overlay: Overlay = {v: 1, ops: []}\n"

export async function writeOverlay(dir: string, source: string): Promise<void> {
  await mkdir(join(dir, 'src'), {recursive: true})
  await writeFile(join(dir, 'src/overlay.ts'), source)
}

export async function makeWorkspace(source: string | null = EMPTY_OVERLAY): Promise<string> {
  const dir = tempDir('variant-')
  await writeFile(join(dir, 'variant.napl'), PROMPT)
  if (source !== null) await writeOverlay(dir, source)
  return dir
}

export function makePlainDirectory(): string {
  return tempDir('plain-')
}
