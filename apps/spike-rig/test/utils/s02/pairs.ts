import type {Cost, PairSide} from '../../../src/s02/pairing.js'

export function traced(taskMs: number, scriptMs: number): Cost {
  return {taskMs, traceMissing: false, scriptMs}
}

export function untraced(taskMs: number): Cost {
  return {taskMs, traceMissing: true, scriptMs: null}
}

const REPORT = {
  variantId: 'v',
  health: [{opId: 'a', status: 'applied'}],
  timing: {storageReadMs: 3, appliedAtMs: 21},
}

export function side(cost: Cost, steps: (Cost | null)[], report = REPORT): PairSide {
  return {cost, report, steps: {costs: steps, failures: []}}
}
