import {Context, type Effect} from 'effect'
import type {ComponentCatalog, ComponentMark} from '../model/component.js'
import type {ModuleComponents} from '../components/read-module.js'

export type ProjectComponents = {
  readonly record: (module: ModuleComponents) => Effect.Effect<void>
  readonly listed: (input: {readonly limit: number}) => Effect.Effect<ComponentCatalog>
  readonly shown: (name: string) => Effect.Effect<ComponentCatalog>
  readonly mark: (input: {readonly name: string; readonly mark: ComponentMark | null}) => Effect.Effect<void>
}

export const ProjectComponents = Context.Service<ProjectComponents>(
  '@conciv/plugin-design-experimental/services/ProjectComponents',
)
