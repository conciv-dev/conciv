import {mkdirSync, writeFileSync} from 'node:fs'
import path from 'node:path'
import type {OutputChunk} from 'rolldown'
import {buildBundle} from './bundle.js'
import {chunkManifest} from './chunks.js'
import {carriesTheBuiltins, isBuiltinPackage, type Engine} from './definition.js'
import {builtHalves, BUNDLER_HALF, dropStaleHalves, PAGE_HALF, PAGE_HALF_INLINE, type Halves} from './halves.js'
import {sourceText} from './source-files.js'

export interface Emission {
  readonly entry: string
  readonly outFile: string
}

function typesSource(outFile: string): string {
  const types = path.basename(outFile, '.cjs')

  return [
    `declare const definition: typeof import('./${types}.js', {with: {'resolution-mode': 'import'}}).default`,
    'export default definition',
    '',
  ].join('\n')
}

function writeArtifact(file: string, source: string): void {
  mkdirSync(path.dirname(file), {recursive: true})
  writeFileSync(file, source)
}

function writePageHalves(outDir: string, halves: Halves): void {
  writeArtifact(path.join(outDir, PAGE_HALF), halves.page)
  writeArtifact(path.join(outDir, PAGE_HALF_INLINE), halves.inline)
}

function writeHalves(outDir: string, halves: Halves): void {
  writePageHalves(outDir, halves)
  writeArtifact(path.join(outDir, BUNDLER_HALF), halves.bundler)
}

function writeBundle(chunks: readonly OutputChunk[], outFile: string): void {
  const outDir = path.dirname(outFile)

  for (const chunk of chunks) writeArtifact(path.join(outDir, chunk.fileName), chunk.code)

  writeArtifact(`${outFile}.manifest.json`, chunkManifest(chunks))
  writeArtifact(path.join(outDir, `${path.basename(outFile, '.cjs')}.d.cts`), typesSource(outFile))
}

function emissionRoot(emission: Emission, engine: Engine | undefined): string {
  return path.resolve(path.dirname(engine?.file ?? emission.entry), '..')
}

export async function emitHalves(emission: Emission, engine: Engine | undefined): Promise<void> {
  const cwd = process.cwd()
  const outDir = path.dirname(emission.outFile)
  const carried = isBuiltinPackage(cwd)
  const root = emissionRoot(emission, engine)
  const halves = engine === undefined || carried ? undefined : await builtHalves({root, outDir, engine})

  if (halves === undefined) {
    if (!carried) dropStaleHalves(outDir)
  } else if (carriesTheBuiltins(cwd)) writePageHalves(outDir, halves)
  else writeHalves(outDir, halves)
}

export async function emitArtifacts(emission: Emission, engine: Engine | undefined): Promise<void> {
  const {entry, outFile} = emission

  await emitHalves(emission, engine)

  if (sourceText(entry) === undefined) return

  const root = emissionRoot(emission, engine)

  writeBundle(await buildBundle({root, entry, outFile}, engine?.lifted === true), outFile)
}
