import type {Cost, PairSide, StepCost} from '../../../src/s02/pairing.js'

export function traced(taskMs: number, scriptMs: number): Cost {
  return {taskMs, traceMissing: false, scriptMs}
}

export function stepped(cost: Cost, applied = true): StepCost {
  return {...cost, applied}
}

export function untraced(taskMs: number): Cost {
  return {taskMs, traceMissing: true, scriptMs: null}
}

const REPORT = {
  variantId: 'v',
  health: [{opId: 'a', status: 'applied'}],
  timing: {storageReadMs: 3, appliedAtMs: 21},
}

export function side(cost: Cost, steps: (StepCost | null)[], report = REPORT): PairSide {
  return {cost, report, steps: {costs: steps, failures: []}}
}
