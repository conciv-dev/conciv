import {HintSchema, type Hint} from '../hints/hint.js'
import type {Delta} from '../model/check.js'
import type {Edge} from '../model/edge.js'
import type {Revision} from '../model/mapping.js'
import type {WidthRun} from '../page/intervals.js'
import type {
  BallotsBehind,
  Departure,
  Looked,
  LookedDifference,
  PixelEvidence,
  PlacedAt,
  Said,
  SourcedTarget,
} from './schemas.js'

const NOTHING = 0

const PAIRED = '\u0000'

type AtInterval = {
  readonly interval: WidthRun
  readonly width: number
  readonly hints: readonly Hint[]
  readonly deltas: readonly Delta[]
}

const pairedKeys = (pairs: readonly Edge[]): ReadonlySet<string> => {
  const held = new Set<string>()
  for (const edge of pairs) if (edge.kind === 'fom-dom') held.add(`${edge.left.key}${PAIRED}${edge.right.key}`)
  return held
}

const placedAt = (input: {readonly hint: Hint; readonly places: ReadonlyMap<string, SourcedTarget>}): PlacedAt => {
  if (!('target' in input.hint)) return {placed: 'untargeted'}
  const {target} = input.hint
  const found = input.places.get(target.key)
  if (found === undefined) return {placed: 'unsought', target}
  if (found.source === null) return {placed: 'unresolved', target, component: found.component}
  return {placed: 'source', target, source: found.source, component: found.component}
}

const namesTheNode = (input: {
  readonly difference: LookedDifference
  readonly design: string
  readonly page: string | null
}): boolean =>
  input.difference.design?.key === input.design || (input.page !== null && input.difference.target?.key === input.page)

const whatThePixelsSaw = (input: {
  readonly looked: Looked
  readonly design: string
  readonly page: string | null
}): PixelEvidence => {
  if (input.looked.compared === null) return {saw: 'unread', unread: [...input.looked.unread]}
  const seen = input.looked.differences.filter((difference) =>
    namesTheNode({difference, design: input.design, page: input.page}),
  )
  return seen.length === NOTHING ? {saw: 'nothing'} : {saw: 'differences', differences: seen}
}

const ballotsBehind = (input: {
  readonly route: string
  readonly revision: Revision
  readonly design: string
}): BallotsBehind => ({
  from: 'ballots',
  route: input.route,
  revision: String(input.revision),
  where: `leftKey == ${JSON.stringify(input.design)}`,
})

const saidBy = (delta: Delta): Said => {
  const {address} = delta
  const scored = {
    answered: 'scored',
    page: delta.pair.right,
    stands: delta.stands,
    verdict: delta.honoured,
    observed: delta.observed,
  } as const
  return address.names === 'unit'
    ? {...scored, address: {...address, members: [...address.members]}}
    : {...scored, address}
}

const saidAbsent = (input: {readonly hint: Hint; readonly paired: ReadonlySet<string>}): Said => {
  if (!('target' in input.hint)) return {answered: 'absent', because: 'untargeted'}
  const named = `${input.hint.design.key}${PAIRED}${input.hint.target.key}`
  return {answered: 'absent', because: input.paired.has(named) ? 'unscored' : 'unpaired'}
}

export const readDepartures = (input: {
  readonly route: string
  readonly revision: Revision
  readonly intervals: readonly AtInterval[]
  readonly pairs: readonly Edge[]
  readonly places: readonly SourcedTarget[]
  readonly pixels: Looked
}): readonly Departure[] => {
  const paired = pairedKeys(input.pairs)
  const places = new Map(input.places.map((place) => [place.target.key, place] as const))
  return input.intervals.flatMap((at) => {
    const scored = new Map<Hint, readonly Delta[]>()
    for (const delta of at.deltas) scored.set(delta.hint, [...(scored.get(delta.hint) ?? []), delta])
    return at.hints.flatMap((hint): readonly Departure[] => {
      if (!HintSchema.safeParse(hint).success) return []
      const design = 'design' in hint ? hint.design : null
      if (design === null) return []
      const place = placedAt({hint, places})
      const ballots = ballotsBehind({route: input.route, revision: input.revision, design: design.key})
      const common = {design, interval: at.interval, width: at.width, hint, place, ballots}
      const deltas = scored.get(hint)
      if (deltas === undefined)
        return [
          {
            ...common,
            says: saidAbsent({hint, paired}),
            pixels: whatThePixelsSaw({looked: input.pixels, design: design.key, page: null}),
          },
        ]
      return deltas.map((delta) => ({
        ...common,
        says: saidBy(delta),
        pixels: whatThePixelsSaw({looked: input.pixels, design: design.key, page: delta.pair.right.key}),
      }))
    })
  })
}
