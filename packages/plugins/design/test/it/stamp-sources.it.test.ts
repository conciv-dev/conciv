import {writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import * as NodePath from '@effect/platform-node/NodePath'
import {Effect, FileSystem, Layer} from 'effect'
import type {BundlerCode, BundlerHooks} from '@conciv/backend-plugin-api/effect/plugin'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {describe, expect, it} from 'vitest'
import {StampMachine} from '../../src/com/stamp-machine.js'
import {makeStampSources, stampHooks} from '../../src/com/stamp.js'

describe('the design tools key the page with nothing published', () => {
  const panel = (heading: string) =>
    [
      'export function Panel() {',
      '  return (',
      '    <section>',
      `      <h1>${heading}</h1>`,
      '    </section>',
      '  )',
      '}',
      '',
    ].join('\n')

  const transformed = (hooks: BundlerHooks, code: string, file: string) =>
    hooks.transform === undefined ? Effect.succeed(null) : hooks.transform(code, file)

  const carried = (stamped: BundlerCode) => {
    const code = typeof stamped === 'string' ? stamped : (stamped?.code ?? '')
    return [...code.matchAll(new RegExp(`${StampMachine.KEY_ATTRIBUTE}="([^"]+)"`, 'g'))].map((match) => match[1] ?? '')
  }

  it('answers the source of every key the page carries, on a first read that missed the edit', async () => {
    const root = tempDir('stamp-sources')
    const file = join(root, 'panel.tsx')
    const first = panel('Pricing')
    const edited = panel('Pricing, in full')
    await writeFile(file, first)
    const answered = await Effect.runPromise(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem
        const hooks = stampHooks({root, fs, react: null})
        const recompute = yield* makeStampSources(root)
        const started = carried(yield* transformed(hooks, first, file))
        const startedSources = yield* recompute.read
        yield* Effect.promise(() => writeFile(file, edited))
        const after = carried(yield* transformed(hooks, edited, file))
        const afterSources = yield* recompute.read
        const cold = yield* makeStampSources(root)
        return {
          started: {page: started, sources: startedSources},
          edited: {page: after, sources: afterSources},
          cold: yield* cold.read,
        }
      }).pipe(Effect.provide(Layer.mergeAll(NodeFileSystem.layer, NodePath.layer))),
    )
    const places = ['panel.tsx:3:5', 'panel.tsx:4:7']
    expect(answered.started.page.map((key) => answered.started.sources[key])).toEqual(places)
    expect(answered.edited.page.map((key) => answered.edited.sources[key])).toEqual(places)
    expect(answered.edited.page.map((key) => answered.cold[key])).toEqual(places)
  })
})
