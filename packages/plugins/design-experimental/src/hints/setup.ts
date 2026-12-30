import {z} from 'zod'
import type {Ref} from '../model/ref.js'

export const SetupSchema = z.strictObject({
  kind: z.literal('setup'),
  need: z.enum(['vocabulary', 'page', 'key']),
  run: z.string().trim().min(1),
  why: z.string().trim().min(1),
})

export type Setup = z.infer<typeof SetupSchema>

const ASK_FOR_A_REGION_THE_DESIGN_HOLDS =
  'ask again for a region the design that was read holds, or for the design this region belongs to; asking for this region again reads the same answer back'

const BUILD_THE_REGION_INTO_THE_PAGE =
  'no call changes this one: the page renders no counterpart of the region, so build one, or ask again for the route that already renders it, before any pairing can exist. accounted is the inventory to build against, one unmatched row per unit the page owes; design_query with from stated, and the same document, answers what each of those nodes is drawn with'

const NOTHING = 0

export const readSetup = (input: {
  readonly region: Ref
  readonly held: number
  readonly paired: number
}): readonly Setup[] => {
  if (input.paired > NOTHING) return []
  if (input.held === NOTHING)
    return [
      {
        kind: 'setup',
        need: 'key',
        run: ASK_FOR_A_REGION_THE_DESIGN_HOLDS,
        why: `the region names ${input.region.model} ${input.region.key}, which is no node of the design that was read, so nothing under it was looked at and the silence that follows says nothing about the page`,
      },
    ]
  return [
    {
      kind: 'setup',
      need: 'page',
      run: BUILD_THE_REGION_INTO_THE_PAGE,
      why: `the region ${input.region.key} holds ${String(input.held)} design nodes and the page pairs to none of them, so nothing under it was looked at and the silence that follows says nothing about the page`,
    },
  ]
}
