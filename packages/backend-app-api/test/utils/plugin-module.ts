import {cp} from 'node:fs/promises'
import {join} from 'node:path'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import * as NodePath from '@effect/platform-node/NodePath'
import {Clock, ConfigProvider, Effect, Latch, Layer, type Scope} from 'effect'
import {effectiveLogs} from '@conciv/types/config-types'
import {LogSettings} from '@internal/log/server'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {EffectFlock, FSUtil, Global, ManagedPolicy, Npm, Watcher} from '../../src/index.js'

export const temporaryPlugins = Effect.promise(async () => {
  const directory = tempDir('plugins-')
  await cp(new URL('../fixtures/plugins/', import.meta.url), directory, {recursive: true})
  return directory
})

export const pausedClock = Effect.gen(function* () {
  const live = yield* Clock.Clock
  const sleeping = yield* Latch.make()
  const woken = yield* Latch.make()
  const clock: Clock.Clock = {
    currentTimeMillis: live.currentTimeMillis,
    currentTimeNanos: live.currentTimeNanos,
    monotonicTimeNanos: live.monotonicTimeNanos,
    currentTimeMillisUnsafe: () => live.currentTimeMillisUnsafe(),
    currentTimeNanosUnsafe: () => live.currentTimeNanosUnsafe(),
    monotonicTimeNanosUnsafe: () => live.monotonicTimeNanosUnsafe(),
    sleep: () => Effect.andThen(sleeping.open, woken.await),
  }
  return {sleeping: sleeping.await, wake: woken.open, provide: Effect.provideService(Clock.Clock, clock)}
})

const logs = LogSettings.layer(effectiveLogs({env: {}, project: {}, global: {}, config: {level: 'off'}}), {
  drain: () => {},
  service: 'conciv',
  environment: 'test',
})

const services = Layer.unwrap(
  Effect.sync(() => tempDir('plugin-host-')).pipe(
    Effect.map((home) =>
      Layer.mergeAll(
        Layer.succeed(ManagedPolicy.ConfiguredPolicies, []),
        Watcher.layer().pipe(Layer.orDie, Layer.provide(Watcher.nativeLayer)),
        Npm.layer.pipe(Layer.provide(EffectFlock.layer({pid: process.pid, hostname: 'test'}))),
      ).pipe(
        Layer.provideMerge(
          Layer.mergeAll(
            FSUtil.layer,
            Global.layerWith({
              cache: join(home, 'cache'),
              config: join(home, 'config'),
              state: join(home, 'state'),
              log: join(home, 'log'),
            }),
            logs,
            ConfigProvider.layer(ConfigProvider.fromEnvRecord({CONCIV_DISABLE_FILEWATCHER: 'true'})),
          ),
        ),
        Layer.provideMerge(Layer.mergeAll(NodeFileSystem.layer, NodePath.layer)),
      ),
    ),
  ),
)

export const run = <A, E>(effect: Effect.Effect<A, E, Layer.Success<typeof services> | Scope.Scope>) =>
  Effect.runPromise(Effect.scoped(Effect.provide(effect, services)))
