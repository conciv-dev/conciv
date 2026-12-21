import {z} from 'zod'
import type {Ref} from '../model/ref.js'

export const SetupSchema = z.strictObject({
  kind: z.literal('setup'),
  need: z.enum(['vocabulary', 'page', 'key']),
  run: z.string().trim().min(1),
  why: z.string().trim().min(1),
})

export type Setup = z.infer<typeof SetupSchema>

const READ_THE_DESIGN = 'design_get'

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
        run: READ_THE_DESIGN,
        why: `the region names ${input.region.model} ${input.region.key}, which is no node of the design that was read, so nothing under it was looked at and the silence that follows says nothing about the page`,
      },
    ]
  return [
    {
      kind: 'setup',
      need: 'page',
      run: READ_THE_DESIGN,
      why: `the region ${input.region.key} holds ${String(input.held)} design nodes and the page pairs to none of them, so nothing under it was looked at and the silence that follows says nothing about the page`,
    },
  ]
}
