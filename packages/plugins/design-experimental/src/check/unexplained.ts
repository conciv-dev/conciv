import type {Hint} from '../hints/hint.js'
import type {Delta} from '../model/check.js'
import type {Ref} from '../model/ref.js'
import type {Looked, LookedDifference, LookedPair, Unexplained} from '../tools/schemas.js'

const NOTHING = 0

const VIOLATED: Delta['honoured'] = 'violated'

type Found = Omit<Unexplained, 'place' | 'pictures'>

const UNNAMED =
  'these pixels differ inside the region and no node of either tree owns a box that covers them, so the vocabulary does not reach them at all: nothing states what should be here'

const UNSTATED =
  'this node differs and the vocabulary states nothing about it at this width, so no channel was in a position to call it right or wrong'

const HONOURED =
  'this node differs although every statement the vocabulary makes about it was honoured, so what differs here is something none of those statements describes'

const sayItMoved = (input: {readonly dx: number; readonly dy: number}): string =>
  `the two crops of this node agree better ${String(Math.abs(input.dx))} across and ${String(Math.abs(input.dy))} down than where each sits, so what it draws is intact and displaced rather than wrong: the fault is in whatever moved it, and this node is not reported as a finding of its own`

type Named = {readonly design: string | null; readonly target: string | null}

const named = (one: {readonly design: Ref | null; readonly target: Ref | null}): Named => ({
  design: one.design?.key ?? null,
  target: one.target?.key ?? null,
})

const theSameNode = (one: Named, other: Named): boolean =>
  one.design !== null && one.design === other.design && (one.target === null || one.target === other.target)

const statedAbout = (input: {readonly hint: Hint; readonly design: string}): boolean =>
  'design' in input.hint && input.hint.design.key === input.design

const displaced = (pair: LookedPair | undefined): {readonly dx: number; readonly dy: number} | null => {
  if (pair === undefined || pair.registered.put !== 'measured') return null
  const {atOffset, atZero, dx, dy} = pair.registered
  if (dx === NOTHING && dy === NOTHING) return null
  return atOffset > atZero ? {dx, dy} : null
}

const whatTheVocabularySays = (input: {
  readonly design: string
  readonly hints: readonly Hint[]
  readonly deltas: readonly Delta[]
}): Found['says'] | null => {
  const states = input.hints.filter((hint) => statedAbout({hint, design: input.design}))
  if (states.length === NOTHING) return 'unstated'
  const violated = input.deltas.some(
    (delta) => delta.honoured === VIOLATED && statedAbout({hint: delta.hint, design: input.design}),
  )
  return violated ? null : 'honoured'
}

const sayWhy = (says: Found['says']): string =>
  says === 'unnamed' ? UNNAMED : says === 'unstated' ? UNSTATED : HONOURED

const unexplainedBy = (input: {
  readonly difference: LookedDifference
  readonly pairs: readonly LookedPair[]
  readonly hints: readonly Hint[]
  readonly deltas: readonly Delta[]
}): readonly Found[] => {
  const {difference} = input
  const at = named(difference)
  const stands = {
    design: difference.design,
    target: difference.target,
    box: difference.box,
    expectedByChance: difference.expectedByChance,
  }
  const pair = input.pairs.find((one) => theSameNode(named(one), at))
  const counted = {pixels: pair?.pixels ?? NOTHING, differing: pair?.differing ?? NOTHING}
  if (at.design === null) return [{...stands, ...counted, says: 'unnamed', why: UNNAMED}]
  const moved = displaced(pair)
  if (moved !== null) return [{...stands, ...counted, says: 'moved', why: sayItMoved(moved)}]
  const says = whatTheVocabularySays({design: at.design, hints: input.hints, deltas: input.deltas})
  return says === null ? [] : [{...stands, ...counted, says, why: sayWhy(says)}]
}

export const readUnexplained = (input: {
  readonly pixels: Looked
  readonly stated: {readonly hints: readonly Hint[]; readonly deltas: readonly Delta[]}
}): readonly Found[] =>
  [...input.pixels.differences, ...input.pixels.unattributed].flatMap((difference) =>
    unexplainedBy({
      difference,
      pairs: input.pixels.pairs,
      hints: input.stated.hints,
      deltas: input.stated.deltas,
    }),
  )
