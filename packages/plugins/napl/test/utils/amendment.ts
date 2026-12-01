import {readFile, writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import type {AttributionClaim} from '../../src/contracts/tools.js'

const PROMPT_ADDITION = '\nHide the cookie banner.\n'
const OVERLAY_AMENDED = [
  "import type {Overlay} from '@internal/overlay'",
  '',
  "export const overlay: Overlay = {v: 1, ops: [], css: '.cookie { display: none }'}",
  '',
].join('\n')

export function claim(promptLines: [number, number], file: string, lines: [number, number]): AttributionClaim {
  return {promptLines, file, lines, direction: 'prompt_to_code'}
}

export const AMENDMENT_CLAIMS: AttributionClaim[] = [
  claim([1, 3], 'src/overlay.ts', [1, 2]),
  {...claim([5, 5], 'src/overlay.ts', [3, 3]), note: 'hide the banner'},
]

export type Originals = {prompt: string; overlay: string}

export async function readOriginals(dir: string): Promise<Originals> {
  return {
    prompt: await readFile(join(dir, 'variant.napl'), 'utf8'),
    overlay: await readFile(join(dir, 'src/overlay.ts'), 'utf8'),
  }
}

export async function amend(dir: string, originals: Originals): Promise<void> {
  await writeFile(join(dir, 'variant.napl'), `${originals.prompt}${PROMPT_ADDITION}`)
  await writeFile(join(dir, 'src/overlay.ts'), OVERLAY_AMENDED)
}
