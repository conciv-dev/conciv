import type {Ref} from '../model/ref.js'
import type {Mapping} from '../model/mapping.js'
import type {DesignRef, Overclaimed} from './schemas.js'
import {type Edge, type EdgeKind, SOLVED_KIND} from '../model/edge.js'

const SEATED_ON_THE_PAGE: readonly EdgeKind[] = [SOLVED_KIND, 'fom-src']

const MORE_THAN_ONE_DESIGN_CLAIMS_IT =
  'more than one design this call read seats a node of its own on this element, and both claims are reported as they were made: a page composed of several designs may be described twice over, so the answer names the contest rather than picking one of the designs and silencing the other'

const ONE_FRAME = 1

type Seat = {readonly at: Ref; readonly by: Overclaimed['by'][number][]}

const seatedAt = (edge: Edge): string => `${edge.right.model}:${edge.right.key}`

const framedAs = (ref: DesignRef): string => `${ref.file}|${ref.node}`

export type OverclaimedFrame = {readonly design: DesignRef; readonly mapping: Mapping | null}

export const readOverclaimed = (frames: readonly OverclaimedFrame[]): readonly Overclaimed[] => {
  const held = new Map<string, Seat>()
  for (const frame of frames)
    for (const edge of frame.mapping?.edges ?? [])
      if (SEATED_ON_THE_PAGE.includes(edge.kind)) {
        const seat = held.get(seatedAt(edge)) ?? {at: edge.right, by: []}
        seat.by.push({frame: frame.design, design: edge.left.key, confidence: edge.confidence})
        held.set(seatedAt(edge), seat)
      }
  return [...held.values()].flatMap((seat) =>
    new Set(seat.by.map((one) => framedAs(one.frame))).size > ONE_FRAME
      ? [{at: seat.at, by: seat.by, reason: MORE_THAN_ONE_DESIGN_CLAIMS_IT}]
      : [],
  )
}
