import type {MeasuredAgainst} from '../model/checkout.js'
import type {Machine} from '../model/machine.js'
import {strategiesApart} from '../model/run.js'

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

const NOTHING = 0

const treeUnread = (run: MeasuredAgainst): string | null =>
  run.treeUnread === null ? null : `the tree run ${run.revision} was measured against was not read: ${run.treeUnread}`

const dirtyTree = (run: MeasuredAgainst): string | null =>
  run.dirty === true ? `run ${run.revision} was measured against uncommitted changes` : null

const unattributed = (run: MeasuredAgainst): string | null =>
  run.checkout === null ? `run ${run.revision} names no checkout` : null

const subjectMoved = (input: ComparabilityInput): readonly (string | null)[] => {
  const {one, other} = input
  return [
    one.designHash !== other.designHash
      ? `run ${one.revision} was measured against the design at ${one.designHash} and run ${other.revision} against the design at ${other.designHash}`
      : null,
    one.pageHash !== other.pageHash
      ? `run ${one.revision} was measured against the page at ${one.pageHash} and run ${other.revision} against the page at ${other.pageHash}`
      : null,
  ]
}

const settlingMoved = (input: ComparabilityInput): readonly (string | null)[] => {
  const {one, other} = input
  return [
    one.checkout !== null && other.checkout !== null && one.checkout !== other.checkout
      ? `run ${one.revision} and run ${other.revision} were measured in different checkouts`
      : null,
    one.head !== null && other.head !== null && one.head !== other.head
      ? `run ${one.revision} was measured against ${one.head} and run ${other.revision} against ${other.head}`
      : null,
    one.tolerances !== other.tolerances
      ? `run ${one.revision} and run ${other.revision} were settled under different tolerances and band tests`
      : null,
  ]
}

const chosenApart = (input: ComparabilityInput): readonly string[] =>
  strategiesApart(input.one.strategies, input.other.strategies).map(
    (apart) =>
      `run ${input.one.revision} was settled by the ${apart.slot} strategy ${apart.one} and run ${input.other.revision} by ${apart.other}`,
  )

export const comparabilityMachine: ComparabilityMachine = (input) => {
  const {one, other} = input
  const apart = [
    ...[one, other].flatMap((run) => [unattributed(run), treeUnread(run), dirtyTree(run)]),
    ...settlingMoved(input),
    ...subjectMoved(input),
  ].filter((why) => why !== null)
  if (apart.length > NOTHING) return {state: 'incomparable', why: apart}
  const {checkout, head} = one
  if (checkout === null || head === null)
    return {state: 'incomparable', why: ['neither run records the tree it was measured against']}
  const differ = chosenApart(input)
  return differ.length > NOTHING ? {state: 'contested', checkout, head, differ} : {state: 'comparable', checkout, head}
}
