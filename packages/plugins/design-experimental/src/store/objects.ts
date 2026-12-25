import {digest} from '../identity/stamp-machine.js'
import type {Model} from '../model/ref.js'
import type {MappingTarget} from '../services/mapping-store.js'

export type ObjectTarget = {readonly project: string} & MappingTarget

const BY_DESIGN: readonly Model[] = ['fom']

const BY_PROJECT: readonly Model[] = ['src']

export const objectId = (input: {
  readonly target: ObjectTarget
  readonly model: Model
  readonly key: string
}): string => {
  const {target, model, key} = input
  if (BY_PROJECT.includes(model)) return digest([target.project, model, key])
  if (BY_DESIGN.includes(model)) return digest([target.project, target.design.file, target.design.node, model, key])
  return digest([target.project, target.route, model, key])
}
