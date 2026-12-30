import type {Shot} from '../model/shot.js'
import {Context, Effect, Result} from 'effect'
import type {FomNode} from '../model/nodes.js'
import type {DesignError} from '../errors/errors.js'
import type {DesignRef, Pasted} from '../tools/schemas.js'
import {type Deadline, NOTHING_UNREACHED, THE_DESIGN_SOURCE, type Tree, type Unreached} from '../model/tree.js'

export type Exported = {readonly shot: Shot} | {readonly unreached: Unreached}

export type DesignSource = {
  readonly read: (
    input: {readonly ref: DesignRef; readonly reread?: boolean} | {readonly pasted: Pasted; readonly ref: DesignRef},
  ) => Effect.Effect<Tree<FomNode>, DesignError>
  readonly shoot: (input: {
    readonly ref: DesignRef
    readonly scale: number
    readonly statedWidth: number | null
    readonly deadline: Deadline
  }) => Effect.Effect<Exported>
}

export const DesignSource = Context.Service<DesignSource>('@conciv/plugin-design-experimental/services/DesignSource')

export type ReadDesign = {readonly tree: Tree<FomNode> | null; readonly unreached: readonly Unreached[]}

export const readDesignTree = (read: Effect.Effect<Tree<FomNode>, DesignError>): Effect.Effect<ReadDesign> =>
  Effect.map(Effect.result(read), (asked) =>
    Result.isFailure(asked)
      ? {tree: null, unreached: [{designSource: THE_DESIGN_SOURCE, reason: asked.failure.message}]}
      : {tree: asked.success, unreached: asked.success.unreached ?? NOTHING_UNREACHED},
  )
