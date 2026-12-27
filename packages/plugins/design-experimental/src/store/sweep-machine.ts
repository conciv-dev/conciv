import type {SweepMachine, SweepStopped, SweptAsset} from '../model/sweep.js'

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
    take: taken.map((asset) => asset.digest),
    bytes: whole - held,
    held,
    stopped,
  }
}
