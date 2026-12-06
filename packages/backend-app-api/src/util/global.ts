import {Context, Effect, FileSystem, Layer} from 'effect'

export const Service = Context.Service<Interface>('@conciv/Global')

export interface Interface {
  readonly cache: string
  readonly config: string
  readonly state: string
  readonly log: string
}

const acquire = (input: Interface) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    yield* Effect.forEach(
      [input.cache, input.config, input.state, input.log],
      (directory) => fs.makeDirectory(directory, {recursive: true}),
      {concurrency: 'unbounded', discard: true},
    ).pipe(Effect.orDie)
    return Service.of(input)
  })

export const layerWith = (input: Interface) => Layer.effect(Service, acquire(input))
