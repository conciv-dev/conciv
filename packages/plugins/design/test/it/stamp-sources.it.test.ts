import {writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import * as NodePath from '@effect/platform-node/NodePath'
import {Effect, FileSystem, Layer, Ref} from 'effect'
import type {BundlerHooks} from '@conciv/backend-plugin-api/effect/plugin'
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

  it('a recompute answers the sources a bundler publication would, before and after an edit', async () => {
    const root = tempDir('stamp-sources')
    const file = join(root, 'panel.tsx')
    const first = panel('Pricing')
    const edited = panel('Pricing, in full')
    await writeFile(file, first)
    const answered = await Effect.runPromise(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem
        const keys = yield* Ref.make<StampMachine.KeyFiles>({})
        const hooks = stampHooks({keys, root, fs, react: null})
        const recompute = yield* makeStampSources(root)
        yield* transformed(hooks, first, file)
        const started = {
          published: StampMachine.keySources(yield* Ref.get(keys)),
          recomputed: yield* recompute.read,
        }
        yield* Effect.promise(() => writeFile(file, edited))
        yield* transformed(hooks, edited, file)
        return {
          started,
          edited: {published: StampMachine.keySources(yield* Ref.get(keys)), recomputed: yield* recompute.read},
        }
      }).pipe(Effect.provide(Layer.mergeAll(NodeFileSystem.layer, NodePath.layer))),
    )
    expect(Object.values(answered.started.published)).toContain('panel.tsx:3:5')
    expect(answered.started.recomputed).toEqual(answered.started.published)
    expect(answered.edited.recomputed).toEqual(answered.edited.published)
  })
})
