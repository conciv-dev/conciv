import {Effect} from 'effect'
import type {Ref} from '../model/ref.js'
import {readLineage} from './settled.js'
import type {Score} from '../model/edge.js'
import type {TextStrategy} from './text.js'
import type {AnyNode} from '../model/nodes.js'
import {readPlaced, type Sided} from './sides.js'
import type {Framing, Nearness} from './geometry.js'
import {Log} from '@conciv/backend-plugin-api/effect'
import {fitTermsWith, readRaw, TERM_NAMES} from './weights.js'
import type {Scorer, ScorerFactory} from '../services/scorer.js'
import {parentCredit, readExplained, readNesting} from './wrappers.js'

const STRUCTURE_WEIGHT = 1

const ONE_DESCENDANT = 1

const ONE_PARENT = 1

const NOT_SETTLED = 0

const sameRef = (one: Ref, other: Ref) => one.model === other.model && one.key === other.key

export type Chosen = {
  readonly text: TextStrategy
  readonly nearness: Nearness
  readonly frame: Framing
  readonly shown: string
}

export const chosenScorer =
  (chosen: Chosen): ScorerFactory =>
  (input) =>
    Effect.gen(function* fit() {
      const left = readPlaced(input.left)
      const right = readPlaced(input.right)
      const fitted = fitTermsWith({
        left,
        right,
        candidacy: input.candidacy,
        styles: input.styles,
        rules: input.rules,
        strategy: chosen.text,
        nearness: chosen.nearness,
        frame: chosen.frame,
      })
      yield* Log.info('design voted on the offset between the two frames before it scored any geometry', {
        nearness: chosen.shown,
        shifted: fitted.vote.took,
        shiftX: fitted.vote.shift.x,
        shiftY: fitted.vote.shift.y,
        unvoted: fitted.vote.unvoted,
        voted: fitted.vote.voted,
        against: fitted.vote.against,
        voters: fitted.vote.voters,
        deltas: fitted.vote.of,
      })
      const lineage = readLineage(input.right)
      const nesting = readNesting({side: right, lineage})
      const explained = readExplained(input.explained)
      const sided = new WeakMap<AnyNode, Sided>()
      for (const one of [...left, ...right]) sided.set(one.node, one)

      const scorer: Scorer = ({left: one, right: other, context}): Score => {
        const scoredLeft = sided.get(one)
        const scoredRight = sided.get(other)
        if (scoredLeft === undefined || scoredRight === undefined) return {total: 0, terms: {}}
        const raw = readRaw({
          left: scoredLeft,
          right: scoredRight,
          shift: fitted.shift,
          scale: fitted.scale,
          reading: fitted.reading,
          nearness: chosen.nearness,
        })
        const below = context.settled.below(scoredLeft.ref, scoredRight.ref)
        const reachable = Math.max(ONE_DESCENDANT, Math.min(below.left, below.right))
        const seeded = context.seeds
          .filter((seed) => sameRef(seed.left, scoredLeft.ref) && sameRef(seed.right, scoredRight.ref))
          .reduce((sum, seed) => sum + seed.weight, 0)
        const above = context.parent
        const settledAbove =
          above === null
            ? NOT_SETTLED
            : parentCredit({
                nesting,
                from: scoredRight.ref.key,
                upTo: above.right.key,
                claimed: context.claimed,
                explained,
                rules: input.rules,
              })
        const terms: Record<string, number> = {
          structure: (STRUCTURE_WEIGHT * (below.shared + settledAbove)) / (reachable + ONE_PARENT),
          seed: seeded,
        }
        for (const name of TERM_NAMES) {
          const weight = fitted.weights[name]
          const read = raw[name]
          if (weight === null || read === null) continue
          terms[name] = weight * read
        }
        const total = Object.values(terms).reduce((sum, value) => sum + value, 0)
        return {total, terms}
      }
      return scorer
    })
