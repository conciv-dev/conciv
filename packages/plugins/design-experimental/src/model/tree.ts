import {z} from 'zod'
import type {Ref} from './ref.js'

export const UnreadFactSchema = z.enum(['text', 'fills', 'autoLayout'])

export type UnreadFact = z.infer<typeof UnreadFactSchema>

export const UnreadSchema = z.object({facts: z.array(UnreadFactSchema).min(1), reason: z.string().min(1)})

export type Unread = z.infer<typeof UnreadSchema>

export const UnservedSchema = z.object({
  width: z.number().int().positive(),
  instead: z.number().int().positive().nullable(),
  reason: z.string().min(1),
})

export type Unserved = z.infer<typeof UnservedSchema>

export const UnreachedSchema = z.object({door: z.string().min(1), reason: z.string().min(1)})

export type Unreached = z.infer<typeof UnreachedSchema>

export const DESIGN_SOURCE_DOOR = 'the design source'

export const NOTHING_UNREACHED: readonly Unreached[] = []

const NO_DOORS = 0

export type Tree<N> = {
  readonly root: N
  readonly byKey: Readonly<Record<string, N>>
  readonly unread?: Unread
  readonly unreached?: readonly Unreached[]
}

export const keepUnreached = <N>(tree: Tree<N>, doors: readonly Unreached[]): Tree<N> =>
  doors.length === NO_DOORS ? tree : {...tree, unreached: [...(tree.unreached ?? []), ...doors]}

export type Hashed = {readonly hash: string}

declare const fingerprint: unique symbol

export type Fingerprint = string & {readonly [fingerprint]: true}

export function readFingerprint(value: string): Fingerprint
export function readFingerprint(value: string): string {
  return value
}

export type Identified = {readonly key: string; readonly fingerprint: Fingerprint | null}

export type Deadline = {readonly ms: number}

export type Answer<A> = {readonly value: A; readonly complete: boolean; readonly pending: readonly Ref[]}
