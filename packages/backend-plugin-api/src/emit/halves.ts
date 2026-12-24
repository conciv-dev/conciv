import {rmSync} from 'node:fs'
import path from 'node:path'
import {bundlerArtefacts} from '@conciv/types/plugin-layout'
import {bundlerHooksSource, declaredId, hooksProblem, injectsOnPage, pageHooksSource} from '../split/analyse.js'
import {langOfFile} from '../split/lang.js'
import {buildBundlerHalf, buildPageHalf} from './half-build.js'
import type {Engine} from './definition.js'
import {namedFrom} from './source-files.js'

export interface Halves {
  readonly page: string
  readonly inline: string
  readonly bundler: string
}

export function halfFile(outDir: string, artefact: keyof typeof bundlerArtefacts): string {
  return path.join(outDir, bundlerArtefacts[artefact])
}

export async function builtHalves(options: {
  readonly root: string
  readonly outDir: string
  readonly engine: Engine
}): Promise<Halves | undefined> {
  const {root, outDir} = options
  const {code, file: engine} = options.engine
  const lang = langOfFile(engine)
  const problem = hooksProblem(code, lang)

  if (problem !== undefined) throw new Error(`${engine}: ${problem}`)

  const bundler = bundlerHooksSource(code, lang)

  if (bundler === undefined || !injectsOnPage(code, lang)) return undefined

  const hooksFile = halfFile(outDir, 'pageHalf')
  const declared = declaredId(code, lang)

  if (declared.problem !== undefined) throw new Error(`${namedFrom(root, engine)} ${declared.problem}`)

  if (declared.id === undefined)
    throw new Error(
      `${engine} injects hooks into the host page, so ${namedFrom(root, hooksFile)} is keyed by the plugin's id, and the definition that declares those hooks declares none`,
    )

  const id = declared.id
  const page = pageHooksSource(code, {lang, id, exported: true})
  const inline = pageHooksSource(code, {lang, id})

  if (page === undefined || inline === undefined)
    throw new Error(
      `${namedFrom(root, engine)} declares hooks that inject on the host page, and the build could not lift them into ${namedFrom(root, hooksFile)}`,
    )

  const bundlerFile = halfFile(outDir, 'bundlerHalf')

  return {
    page: await buildPageHalf({root, entry: engine, hooksFile, source: page}),
    inline: await buildPageHalf({root, entry: engine, hooksFile: halfFile(outDir, 'pageHalfInline'), source: inline}),
    bundler: await buildBundlerHalf({root, entry: engine, hooksFile: bundlerFile, source: bundler}),
  }
}

export function dropStaleHalves(outDir: string): void {
  for (const artefact of Object.keys(bundlerArtefacts) as (keyof typeof bundlerArtefacts)[])
    rmSync(halfFile(outDir, artefact), {force: true})
}
