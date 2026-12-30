import {Effect, Latch} from 'effect'
import {describe, expect, it} from 'vitest'
import {makeBundler} from '../../src/core/plugin/bundler.js'
import {bundlerTransform} from '../../src/core/plugin/host.js'
import type {BundlerHooks} from '@conciv/backend-plugin-api/effect/plugin'

describe('plugin bundler hooks', () => {
  it('orders transforms and first answers by enforce, preserving registration order within each group', () =>
    Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const bundler = yield* makeBundler(yield* Latch.make(true))
          const hooks = (name: string): BundlerHooks => ({
            transform: (code) => Effect.succeed(code + name),
            resolveId: (id) => Effect.succeed(id.includes(name) ? name : null),
            load: (id) => Effect.succeed(id.includes(name) ? name : null),
          })
          const firstPlugin = bundlerTransform(bundler.register, 'first')
          yield* firstPlugin((editor) => {
            editor.add(hooks('e'), {enforce: 'post'})
            editor.add(hooks('c'))
            editor.add(hooks('a'), {enforce: 'pre'})
          })
          const secondPlugin = bundlerTransform(bundler.register, 'second')
          yield* secondPlugin((editor) => {
            editor.add(hooks('b'), {enforce: 'pre'})
            editor.add(hooks('d'))
            editor.add(hooks('f'), {enforce: 'post'})
          })
          expect(yield* bundler.transform('', 'entry.js')).toEqual({code: 'abcdef'})
          for (const id of ['abcdef', 'bcdef', 'cdef', 'def', 'ef', 'f']) {
            expect(yield* bundler.resolveId(id, undefined)).toBe(id[0])
            expect(yield* bundler.loadModule(id)).toEqual({code: id[0]})
          }
        }),
      ),
    ))

  it('names enforce when a plugin passes an invalid order', async () => {
    const invalid = Effect.gen(function* () {
      const bundler = yield* makeBundler(yield* Latch.make(true))
      const invalidPlugin = bundlerTransform(bundler.register, 'invalid')
      yield* invalidPlugin((editor) => {
        Reflect.apply(editor.add, editor, [{}, {enforce: 'early'}])
      })
    })
    await expect(Effect.runPromise(Effect.scoped(invalid))).rejects.toThrow(/enforce/u)
  })
})
