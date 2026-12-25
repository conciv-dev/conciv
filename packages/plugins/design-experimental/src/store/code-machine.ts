import type {SettledBy} from '../model/code.js'
import type {Machine} from '../model/machine.js'
import {strategiesApart, type ChosenStrategies} from '../model/run.js'

type ReuseInput = {
  readonly revision: string
  readonly stored: SettledBy
  readonly running: SettledBy
  readonly strategies: {readonly stored: ChosenStrategies; readonly running: ChosenStrategies}
}

export type ReuseOutput =
  | {readonly state: 'current'; readonly version: string}
  | {readonly state: 'moved'; readonly why: readonly string[]}
  | {readonly state: 'settled-otherwise'; readonly why: readonly string[]}
  | {readonly state: 'unvouched'; readonly why: readonly string[]}

type ReuseMachine = Machine<ReuseInput, ReuseOutput>

const NOTHING = 0

const versionMoved = (input: ReuseInput): string | null =>
  input.stored.version !== null && input.running.version !== null && input.stored.version !== input.running.version
    ? `the pairing at revision ${input.revision} was settled by version ${input.stored.version} of this plugin and this call runs version ${input.running.version}`
    : null

const commitMoved = (input: ReuseInput): string | null =>
  input.stored.commit !== null && input.running.commit !== null && input.stored.commit !== input.running.commit
    ? `the pairing at revision ${input.revision} was settled by the code this plugin carried at ${input.stored.commit} and this call runs the code it carries at ${input.running.commit}`
    : null

const namesNoCode = (input: ReuseInput): string | null =>
  input.stored.version === null
    ? `the pairing at revision ${input.revision} names no version of this plugin, so the code that settled it cannot be read`
    : null

const NO_REASON = 'no reason was read'

const runsUnnamed = (input: ReuseInput): string =>
  `the code running could not name its own version, so it cannot say whether it is the code that settled the pairing at revision ${input.revision}: ${input.running.unread ?? NO_REASON}`

const settledDirty = (input: ReuseInput): string | null =>
  input.stored.dirty === true
    ? `the pairing at revision ${input.revision} was settled by a working copy of this plugin that carried uncommitted changes, which names no code any commit holds`
    : null

const runsDirty = (input: ReuseInput): string | null =>
  input.running.dirty === true
    ? `this call runs a working copy of this plugin that carries uncommitted changes, so it can neither prove that the code which settled the pairing at revision ${input.revision} is the code running now nor prove that it is not`
    : null

const settledOtherwise = (input: ReuseInput): readonly string[] =>
  strategiesApart(input.strategies.stored, input.strategies.running).map(
    (apart) =>
      `the pairing at revision ${input.revision} was settled by the ${apart.slot} strategy ${apart.one} and this call runs ${apart.other}`,
  )

export const reuseMachine: ReuseMachine = (input) => {
  const apart = [versionMoved(input), commitMoved(input), namesNoCode(input)].filter((why) => why !== null)
  if (apart.length > NOTHING) return {state: 'moved', why: apart}
  const otherwise = settledOtherwise(input)
  if (otherwise.length > NOTHING) return {state: 'settled-otherwise', why: otherwise}
  const doubted = [settledDirty(input), runsDirty(input)].filter((why) => why !== null)
  const {version} = input.running
  if (version === null) return {state: 'unvouched', why: [runsUnnamed(input), ...doubted]}
  if (doubted.length > NOTHING) return {state: 'unvouched', why: doubted}
  return {state: 'current', version}
}
