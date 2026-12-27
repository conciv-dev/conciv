import {z} from 'zod'
import type {Machine} from './machine.js'
import type {ChosenStrategies} from './run.js'

const CheckoutStateSchema = z.enum(['live', 'dormant'])

export type CheckoutState = z.infer<typeof CheckoutStateSchema>

const CheckoutPlaceSchema = z.object({
  id: z.string().min(1),
  path: z.string().min(1),
  repo: z.string().min(1).nullable(),
  parent: z.string().min(1).nullable(),
})

export type CheckoutPlace = z.infer<typeof CheckoutPlaceSchema>

const CheckoutTreeSchema = z.discriminatedUnion('state', [
  z.object({
    state: z.literal('read'),
    branch: z.string().min(1).nullable(),
    head: z.string().min(1),
    dirty: z.boolean(),
  }),
  z.object({state: z.literal('unread'), why: z.string().min(1)}),
])

export type CheckoutTree = z.infer<typeof CheckoutTreeSchema>

export type MeasuredAgainst = {
  readonly revision: string
  readonly checkout: string | null
  readonly branch: string | null
  readonly head: string | null
  readonly dirty: boolean | null
  readonly treeUnread: string | null
  readonly strategies: ChosenStrategies
  readonly tolerances: string
  readonly designHash: string
  readonly pageHash: string
}

export type ComparabilityInput = {
  readonly one: MeasuredAgainst
  readonly other: MeasuredAgainst
}

export type ComparabilityOutput =
  | {readonly state: 'comparable'; readonly checkout: string; readonly head: string}
  | {
      readonly state: 'contested'
      readonly checkout: string
      readonly head: string
      readonly differ: readonly string[]
    }
  | {readonly state: 'incomparable'; readonly why: readonly string[]}

export type ComparabilityMachine = Machine<ComparabilityInput, ComparabilityOutput>

export const DORMANT: CheckoutState = 'dormant'

export const LIVE: CheckoutState = 'live'
