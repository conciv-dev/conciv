import {Context, type Effect} from 'effect'
import type {ModuleComponents} from '../components/read-module.js'
import type {AvailableComponent, ComponentMark, Obtain, RankedCatalog} from '../model/component.js'

export type ProjectComponents = {
  readonly obtain: Effect.Effect<Obtain>
  readonly record: (module: ModuleComponents) => Effect.Effect<void>
  readonly listed: (input: {readonly limit: number}) => Effect.Effect<RankedCatalog>
  readonly shown: (name: string) => Effect.Effect<RankedCatalog>
  readonly available: (names: readonly string[]) => Effect.Effect<readonly AvailableComponent[]>
  readonly mark: (input: {readonly name: string; readonly mark: ComponentMark | null}) => Effect.Effect<void>
}

export const ProjectComponents = Context.Service<ProjectComponents>(
  '@conciv/plugin-design-experimental/services/ProjectComponents',
)
