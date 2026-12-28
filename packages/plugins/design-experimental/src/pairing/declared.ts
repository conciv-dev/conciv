import {edgeModels, SOLVED_KIND} from '../model/edge.js'
import type {AnyNode} from '../model/nodes.js'
import type {Seed} from '../model/seed.js'
import type {Tree} from '../model/tree.js'
import type {PageClaim} from '../page/stamps.js'

const [DESIGN_MODEL, PAGE_MODEL] = edgeModels(SOLVED_KIND)

const NO_WEIGHT = 0

const NOTHING_CLAIMED: readonly PageClaim[] = []

export const readClaims = (reading: {readonly claims?: readonly PageClaim[]} | null): readonly PageClaim[] =>
  reading?.claims ?? NOTHING_CLAIMED

export const declaredSeeds = (input: {
  readonly claims: readonly PageClaim[]
  readonly design: Tree<AnyNode>
  readonly page: Tree<AnyNode>
}): readonly Seed[] =>
  input.claims.flatMap((claim): readonly Seed[] =>
    input.design.byKey[claim.fom] === undefined || input.page.byKey[claim.node] === undefined
      ? []
      : [
          {
            left: {model: DESIGN_MODEL, key: claim.fom},
            right: {model: PAGE_MODEL, key: claim.node},
            weight: NO_WEIGHT,
            why: {by: 'declared'},
          },
        ],
  )
