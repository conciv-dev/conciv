import type {Machine} from '../model/machine.js'
import type {Hashed} from '../model/tree.js'
import type {Retention} from '../pairing/retention.js'

export type SweptAsset = {
  readonly digest: string
  readonly bytes: number
  readonly at: number
  readonly reachable: boolean
}

export type SweepInput = Hashed & {
  readonly assets: readonly SweptAsset[]
  readonly now: number
  readonly retention: Retention
}

export type SweepStopped = 'under the ceiling' | 'nothing left to take' | 'budget spent'

export type SweepOutput = Hashed & {
  readonly take: readonly string[]
  readonly bytes: number
  readonly held: number
  readonly stopped: SweepStopped
}

export type SweepMachine = Machine<SweepInput, SweepOutput>

const NOTHING = 0

const oldest = (assets: readonly SweptAsset[]): readonly SweptAsset[] =>
  assets.toSorted((one, other) => one.at - other.at)

const past = (input: {readonly assets: readonly SweptAsset[]; readonly now: number; readonly graceMs: number}) =>
  input.assets.filter((asset) => input.now - asset.at >= input.graceMs)

export const sweepMachine: SweepMachine = (input) => {
  const {graceMs, ceilingBytes, perSweep} = input.retention
  const sweepable = oldest(past({assets: input.assets, now: input.now, graceMs}))
  const unreachable = sweepable.filter((asset) => !asset.reachable)
  const reachable = sweepable.filter((asset) => asset.reachable)
  const whole = input.assets.reduce((bytes, asset) => bytes + asset.bytes, NOTHING)
  const taken: SweptAsset[] = []
  let held = whole
  for (const asset of unreachable) {
    if (taken.length === perSweep) break
    taken.push(asset)
    held -= asset.bytes
  }
  for (const asset of reachable) {
    if (held <= ceilingBytes || taken.length === perSweep) break
    taken.push(asset)
    held -= asset.bytes
  }
  const left = unreachable.length + reachable.length - taken.length
  const spent = taken.length === perSweep && left > NOTHING
  const stopped: SweepStopped = spent
    ? 'budget spent'
    : held > ceilingBytes
      ? 'nothing left to take'
      : 'under the ceiling'
  return {
    hash: input.hash,
    take: taken.map((asset) => asset.digest),
    bytes: whole - held,
    held,
    stopped,
  }
}
