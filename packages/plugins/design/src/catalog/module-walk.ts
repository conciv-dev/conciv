import {Context, type Effect} from 'effect'
import type {EvlogError} from 'evlog'
import type {Scan} from '../model/catalog.js'

export interface ModuleWalkShape {
  readonly scan: (cwd: string) => Effect.Effect<Scan, EvlogError>
  readonly resolves: (from: string, specifier: string) => Effect.Effect<boolean, EvlogError>
}

export const ModuleWalk = Context.Service<ModuleWalkShape>('@conciv/plugin-design/ModuleWalk')
