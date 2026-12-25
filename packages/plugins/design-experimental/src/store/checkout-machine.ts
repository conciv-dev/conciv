import type {MeasuredAgainst} from '../model/checkout.js'
import type {Machine} from '../model/machine.js'
import type {Hashed} from '../model/tree.js'

export type ComparabilityInput = Hashed & {
  readonly one: MeasuredAgainst
  readonly other: MeasuredAgainst
}

export type ComparabilityOutput = Hashed &
  (
    | {readonly state: 'comparable'; readonly checkout: string; readonly head: string}
    | {readonly state: 'incomparable'; readonly why: readonly string[]}
  )

export type ComparabilityMachine = Machine<ComparabilityInput, ComparabilityOutput>

const NOTHING = 0

const treeUnread = (run: MeasuredAgainst): string | null =>
  run.treeUnread === null ? null : `the tree run ${run.revision} was measured against was not read: ${run.treeUnread}`

const dirtyTree = (run: MeasuredAgainst): string | null =>
  run.dirty === true ? `run ${run.revision} was measured against uncommitted changes` : null

const unattributed = (run: MeasuredAgainst): string | null =>
  run.checkout === null ? `run ${run.revision} names no checkout` : null

export const comparabilityMachine: ComparabilityMachine = (input) => {
  const {one, other} = input
  const apart = [
    ...[one, other].flatMap((run) => [unattributed(run), treeUnread(run), dirtyTree(run)]),
    one.checkout !== null && other.checkout !== null && one.checkout !== other.checkout
      ? `run ${one.revision} and run ${other.revision} were measured in different checkouts`
      : null,
    one.head !== null && other.head !== null && one.head !== other.head
      ? `run ${one.revision} was measured against ${one.head} and run ${other.revision} against ${other.head}`
      : null,
    one.settings !== other.settings
      ? `run ${one.revision} and run ${other.revision} were settled under different settings`
      : null,
  ].filter((why) => why !== null)
  if (apart.length > NOTHING) return {hash: input.hash, state: 'incomparable', why: apart}
  const {checkout, head} = one
  if (checkout === null || head === null)
    return {hash: input.hash, state: 'incomparable', why: ['neither run records the tree it was measured against']}
  return {hash: input.hash, state: 'comparable', checkout, head}
}
