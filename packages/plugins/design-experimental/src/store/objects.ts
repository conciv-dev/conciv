import {digest} from '../identity/stamp-machine.js'
import type {Model, Ref} from '../model/ref.js'
import type {MappingTarget} from '../services/mapping-store.js'

export type ObjectTarget = {readonly project: string} & MappingTarget

export const objectId = (input: {readonly target: ObjectTarget; readonly model: Model; readonly key: string}): string =>
  digest([
    input.target.project,
    input.target.route,
    input.target.design.file,
    input.target.design.node,
    input.model,
    input.key,
  ])

export const refObjectId = (target: ObjectTarget, ref: Ref): string =>
  objectId({target, model: ref.model, key: ref.key})
