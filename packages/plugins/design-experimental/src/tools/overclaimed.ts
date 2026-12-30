import type {Ref} from '../model/ref.js'
import type {Mapping} from '../model/mapping.js'
import {bandsOverlap} from '../pairing/governs.js'
import type {WidthBand} from '../page/intervals.js'
import type {DesignRef, Overclaimed} from './schemas.js'
import {type Edge, type EdgeKind, SOLVED_KIND} from '../model/edge.js'

const SEATED_ON_THE_PAGE: readonly EdgeKind[] = [SOLVED_KIND, 'fom-src']

const MORE_THAN_ONE_DESIGN_CLAIMS_IT =
  'more than one design this call read seats a node of its own on this element at a width both of them govern, and both claims are reported as they were made: a page composed of several designs may be described twice over, so the answer names the contest rather than picking one of the designs and silencing the other. Two frames of one design drawn at two widths govern no width in common and are not in it: they are one design read at the widths it was drawn at'

const ONE_FRAME = 1

type Claimant = Overclaimed['by'][number]

type Claim = {readonly claimant: Claimant; readonly band: WidthBand}

type Seat = {readonly at: Ref; readonly by: Claim[]}

const seatedAt = (edge: Edge): string => `${edge.right.model}:${edge.right.key}`

const framedAs = (ref: DesignRef): string => `${ref.file}|${ref.node}`

const rivals = (claim: Claim, other: Claim): boolean =>
  framedAs(other.claimant.frame) !== framedAs(claim.claimant.frame) && bandsOverlap(claim.band, other.band)

const contestedBy = (claims: readonly Claim[]): readonly Claimant[] =>
  claims.filter((claim) => claims.some((other) => rivals(claim, other))).map((claim) => claim.claimant)

export type OverclaimedFrame = {
  readonly design: DesignRef
  readonly band: WidthBand
  readonly mapping: Mapping | null
}

export const readOverclaimed = (frames: readonly OverclaimedFrame[]): readonly Overclaimed[] => {
  const held = new Map<string, Seat>()
  for (const frame of frames)
    for (const edge of frame.mapping?.edges ?? [])
      if (SEATED_ON_THE_PAGE.includes(edge.kind)) {
        const seat = held.get(seatedAt(edge)) ?? {at: edge.right, by: []}
        seat.by.push({
          claimant: {frame: frame.design, design: edge.left.key, confidence: edge.confidence},
          band: frame.band,
        })
        held.set(seatedAt(edge), seat)
      }
  return [...held.values()].flatMap((seat) => {
    const by = contestedBy(seat.by)
    return new Set(by.map((one) => framedAs(one.frame))).size > ONE_FRAME
      ? [{at: seat.at, by: [...by], reason: MORE_THAN_ONE_DESIGN_CLAIMS_IT}]
      : []
  })
}
