import {Context, type Effect} from 'effect'
import type {ComponentCatalog, ComponentMark} from '../model/component.js'
import type {ModuleComponents} from '../components/read-module.js'

export type Components = {
  readonly record: (module: ModuleComponents) => Effect.Effect<void>
  readonly listed: (input: {readonly limit: number}) => Effect.Effect<ComponentCatalog>
  readonly shown: (name: string) => Effect.Effect<ComponentCatalog>
  readonly mark: (input: {readonly name: string; readonly mark: ComponentMark | null}) => Effect.Effect<void>
}

export const Components = Context.Service<Components>('@conciv/plugin-design-experimental/services/Components')
