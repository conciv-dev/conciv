import {Context, type Effect} from 'effect'
import type {DesignError} from '../errors/errors.js'
import type {KeyedFile, Opening} from '../model/opening.js'

export type Carrier = {
  readonly carry: (input: {
    readonly before: KeyedFile | null
    readonly after: readonly Opening[]
  }) => Readonly<Record<number, string>>
  readonly changed: (input: {readonly root: string}) => Effect.Effect<readonly string[], DesignError>
}

export const Carrier = Context.Service<Carrier>('@conciv/plugin-design-experimental/services/Carrier')
