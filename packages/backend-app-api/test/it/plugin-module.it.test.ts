import {cp, rm, writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {Cause, Effect, Exit, Fiber} from 'effect'
import {describe, expect, it} from 'vitest'
import {pluginHostErrors} from '@conciv/errors'
import * as PluginModule from '../../src/core/plugin/module.js'
import {pausedClock, run, temporaryPlugins} from '../utils/plugin-module.js'

describe('a plugin path whose bundle is rewritten under the engine', () => {
  it('a target gone while its build runs loads once it is back, and a target that stays gone fails without a defect', () =>
    run(
      Effect.gen(function* () {
        const fixtures = yield* temporaryPlugins
        const target = join(fixtures, 'greeter')
        const copy = join(fixtures, 'greeter-copy')
        const modules = yield* PluginModule.make()
        const add = (plugin: string) => ({type: 'add' as const, target: plugin, options: {}})
        const clock = yield* pausedClock

        yield* Effect.promise(() => cp(target, copy, {recursive: true}))
        yield* Effect.promise(() => rm(target, {recursive: true, force: true}))
        const loading = yield* Effect.forkChild(clock.provide(modules.load(add(target), {running: {server: true}})))
        yield* clock.sleeping
        yield* Effect.promise(() => cp(copy, target, {recursive: true}))
        yield* clock.wake

        expect(yield* Fiber.await(loading)).toMatchObject(Exit.succeed({id: 'greeter'}))

        const entry = join(target, 'server.ts')
        const unwritten = yield* pausedClock
        yield* Effect.promise(() => rm(entry))
        const rewriting = yield* Effect.forkChild(
          unwritten.provide(modules.load(add(target), {running: {server: true}})),
        )
        yield* unwritten.sleeping
        yield* Effect.promise(() => cp(join(copy, 'server.ts'), entry))
        yield* unwritten.wake

        expect(yield* Fiber.await(rewriting)).toMatchObject(Exit.succeed({id: 'greeter'}))

        const halving = yield* pausedClock
        yield* Effect.promise(() => rm(join(copy, 'server.ts')))
        yield* Effect.promise(() => writeFile(join(copy, 'plugin-experimental.cjs'), 'module.exports = {}\n'))
        const half = yield* Effect.forkChild(
          halving.provide(modules.load(add(copy), {running: {server: true, experimental: true}})),
        )
        yield* halving.sleeping
        yield* halving.wake
        const halved = yield* Fiber.await(half)

        expect(Exit.isFailure(halved) && Cause.squash(halved.cause)).toMatchObject({
          code: pluginHostErrors.TARGET_UNREADABLE.code,
        })

        const exploding = yield* pausedClock
        const threw = yield* Effect.exit(
          exploding.provide(modules.load(add(join(fixtures, 'throws-on-import')), {running: {server: true}})),
        )

        expect(Exit.isFailure(threw) && Cause.hasDies(threw.cause)).toBe(false)
        expect(Exit.isFailure(threw) && Cause.squash(threw.cause)).toMatchObject({
          code: pluginHostErrors.ENTRYPOINT_UNLOADABLE.code,
        })
        expect(exploding.slept()).toBe(false)

        const cold = yield* pausedClock
        const exit = yield* Effect.exit(cold.provide(modules.load(add(join(fixtures, 'never-built')))))

        expect(Exit.isFailure(exit) && Cause.hasDies(exit.cause)).toBe(false)
        expect(Exit.isFailure(exit) && Cause.squash(exit.cause)).toMatchObject({
          code: pluginHostErrors.TARGET_UNREADABLE.code,
        })
        expect(cold.slept()).toBe(false)
      }),
    ))
})
